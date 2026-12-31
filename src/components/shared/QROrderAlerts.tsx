import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { Bell, CheckCheck, ExternalLink, Volume2, VolumeX } from "lucide-react";

type InboxRow = {
  id: string;
  user_id: string;
  read_at: string | null;
  delivered_at: string;
  notification: {
    id: string;
    event_type: string;
    title: string;
    body: string;
    route: string | null;
    priority: string;
    created_at: string;
    branch_id: string | null;
  };
};

/** Durable, per-user notification inbox. Read state lives in Supabase, not component memory. */
export function QROrderAlerts() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const seenIds = useRef<Set<string> | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try { return localStorage.getItem("baryka-notification-sound") === "on"; } catch { return false; }
  });

  useEffect(() => {
    let active = true;
    const resolveAppUser = async () => {
      const { data, error } = await supabase.rpc("current_app_user_id");
      if (active && !error) setUserId((data as string | null) ?? null);
    };
    void resolveAppUser();
    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      seenIds.current = null;
      void Promise.resolve().then(resolveAppUser);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["notification-inbox", userId],
    enabled: !!userId,
    refetchInterval: 30000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notification_recipients" as any)
        .select("id, user_id, read_at, delivered_at, notification:notifications!inner(id, event_type, title, body, route, priority, created_at, branch_id)")
        .eq("user_id", userId!)
        .is("archived_at", null)
        .order("delivered_at", { ascending: false })
        .limit(60);
      if (error) throw error;
      return (data ?? []) as unknown as InboxRow[];
    },
  });

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`notification-inbox:${userId}`)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "notification_recipients", filter: `user_id=eq.${userId}`,
      }, () => {
        void qc.invalidateQueries({ queryKey: ["notification-inbox", userId] });
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [userId, qc]);

  const unreadCount = useMemo(() => rows.filter((row) => !row.read_at).length, [rows]);

  useEffect(() => {
    if (isLoading || !userId) return;
    const current = new Set(rows.map((row) => row.id));
    if (seenIds.current === null) { seenIds.current = current; return; }
    const fresh = rows.filter((row) => !seenIds.current!.has(row.id));
    seenIds.current = current;
    for (const row of fresh) {
      const safeRoute = row.notification.route?.startsWith("/") ? row.notification.route : null;
      toast(row.notification.title, {
        description: row.notification.body,
        duration: 9000,
        action: safeRoute ? { label: "Abrir", onClick: () => navigate(safeRoute) } : undefined,
      });
      if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") {
        try {
          const systemNotification = new Notification(row.notification.title, {
            body: row.notification.body,
            tag: `baryka-${row.notification.id}`,
            icon: "/favicon.ico",
          });
          systemNotification.onclick = () => {
            window.focus();
            if (safeRoute) navigate(safeRoute);
            systemNotification.close();
          };
        } catch { /* Browser notifications may be unavailable in installed environments. */ }
      }
      if (soundEnabled && audio.current?.state === "running") {
        const ctx = audio.current;
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = row.notification.priority === "urgent" ? 1046 : 880;
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.2);
        oscillator.connect(gain);
        gain.connect(ctx.destination);
        oscillator.start();
        oscillator.stop(ctx.currentTime + 0.21);
      }
    }
  }, [rows, isLoading, userId, navigate, soundEnabled]);

  const enableSound = async () => {
    try {
      const Ctx = window.AudioContext;
      if (!Ctx) { toast.error("Este navegador no admite audio web"); return; }
      if (!audio.current) audio.current = new Ctx();
      await audio.current.resume();
      localStorage.setItem("baryka-notification-sound", "on");
      setSoundEnabled(true);
      if ("Notification" in window && Notification.permission === "default") {
        try { await Notification.requestPermission(); } catch { /* permission prompt may be blocked */ }
      }
      toast.success("Sonido de notificaciones activado en este dispositivo");
    } catch {
      toast.error("No se pudo activar el sonido");
    }
  };

  const disableSound = () => {
    localStorage.setItem("baryka-notification-sound", "off");
    setSoundEnabled(false);
    toast.info("Sonido desactivado en este dispositivo");
  };

  useEffect(() => {
    if (!soundEnabled) return;
    const unlock = async () => {
      try {
        if (!audio.current) audio.current = new AudioContext();
        if (audio.current.state === "suspended") await audio.current.resume();
      } catch { /* Audio remains unavailable until the browser allows it. */ }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void unlock();
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [soundEnabled]);

  const markRead = async (row: InboxRow) => {
    if (!row.read_at && userId) {
      const { error } = await supabase.from("notification_recipients" as any)
        .update({ read_at: new Date().toISOString() })
        .eq("id", row.id).eq("user_id", userId).select("id").maybeSingle();
      if (error || !data) { toast.error("No se pudo marcar como leída"); return; }
      await qc.invalidateQueries({ queryKey: ["notification-inbox", userId] });
    }
    setOpen(false);
    const route = row.notification.route;
    if (route?.startsWith("/")) navigate(route);
  };

  const markAllRead = async () => {
    if (!userId || unreadCount === 0) return;
    const { data, error } = await supabase.from("notification_recipients" as any)
      .update({ read_at: new Date().toISOString() })
      .eq("user_id", userId).is("read_at", null).select("id");
    if (error || !data?.length) { toast.error("No se pudieron marcar todas como leídas"); return; }
    await qc.invalidateQueries({ queryKey: ["notification-inbox", userId] });
    toast.success("Notificaciones marcadas como leídas");
  };

  return (
    <div className="relative g-topbar-qr-alerts">
      <button type="button" className="glass g-topbar-bell relative" aria-label="Notificaciones" title="Notificaciones"
        onClick={() => setOpen((value) => !value)}>
        <Bell size={18} />
        {unreadCount > 0 && <span className="g-topbar-bell-dot">{unreadCount > 9 ? "9+" : unreadCount}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 z-[100] w-[min(92vw,400px)] rounded-xl border border-border bg-card text-card-foreground shadow-2xl overflow-hidden">
          <div className="p-3 border-b border-border flex items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-sm">Notificaciones</div>
              <div className="text-xs text-muted-foreground">{unreadCount} sin leer · sincronizadas entre dispositivos</div>
            </div>
            <div className="flex items-center gap-1">
              <button type="button" title={soundEnabled ? "Desactivar sonido" : "Activar sonido"}
                onClick={soundEnabled ? disableSound : enableSound}
                className="rounded-lg border border-border p-2">
                {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
              </button>
              <button type="button" title="Marcar todas como leídas" disabled={!unreadCount}
                onClick={() => void markAllRead()} className="rounded-lg border border-border p-2 disabled:opacity-40">
                <CheckCheck size={15} />
              </button>
            </div>
          </div>
          <div className="max-h-[min(65vh,480px)] overflow-y-auto">
            {rows.map((row) => (
              <button key={row.id} type="button" onClick={() => void markRead(row)}
                className={`w-full text-left p-3 border-b border-border last:border-0 hover:bg-muted/60 flex items-start gap-3 ${row.read_at ? "opacity-70" : "bg-primary/[0.04]"}`}>
                <span className={`mt-0.5 rounded-full p-2 ${row.read_at ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary"}`}>
                  <Bell size={15} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="font-semibold text-sm">{row.notification.title}</span>
                    {!row.read_at && <span className="h-2 w-2 rounded-full bg-primary shrink-0" />}
                  </span>
                  <span className="block text-xs text-muted-foreground mt-0.5">{row.notification.body}</span>
                  <span className="block text-[11px] text-muted-foreground mt-1">
                    {new Date(row.notification.created_at).toLocaleString("es-CU")}
                  </span>
                </span>
                {row.notification.route && <ExternalLink size={14} className="shrink-0 text-muted-foreground" />}
              </button>
            ))}
            {!isLoading && rows.length === 0 && (
              <div className="p-6 text-center text-sm text-muted-foreground">No tienes notificaciones.</div>
            )}
            {isLoading && <div className="p-6 text-center text-sm text-muted-foreground">Cargando notificaciones…</div>}
          </div>
          <div className="p-2 border-t border-border text-[11px] text-muted-foreground text-center">
            La lectura se guarda en tu cuenta y se sincroniza con tus otros dispositivos.
          </div>
        </div>
      )}
    </div>
  );
}
