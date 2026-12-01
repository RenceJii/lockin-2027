package app.lockin.guard;

import android.accessibilityservice.AccessibilityService;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.accessibility.AccessibilityEvent;

/**
 * Watches only which app comes to the front (no screen content is read).
 * During a session: social apps → vibrate + home + block screen; any other app → vibrate + back to Lock In.
 * Outside a session it does nothing, so other apps are never affected.
 */
public class GuardService extends AccessibilityService {
  private final Handler h = new Handler(Looper.getMainLooper());
  private String last = "";
  private long lastAct = 0, fallbackAt = 0, lastCountedAt = 0;
  private String lastCounted = "";

  @Override
  public void onAccessibilityEvent(AccessibilityEvent e) {
    if (e == null || e.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return;
    if (!Session.active(this)) return;
    String pkg = e.getPackageName() == null ? "" : e.getPackageName().toString();
    if (pkg.equals(last)) return; // same app still in front

    Rules.Kind kind = Rules.classify(pkg, getPackageName());
    if (kind == Rules.Kind.OWN || kind == Rules.Kind.ALLOWED) { last = pkg; return; }

    long now = SystemClock.elapsedRealtime();
    if (now - lastAct < 1500) return; // just reacted; not marked as seen, so the next change is checked again
    last = pkg;
    lastAct = now;
    // one attempt per escape: not the Home screen after our own fallback, not the same app still loading behind us
    boolean repeat = pkg.equals(lastCounted) && now - lastCountedAt < 6000;
    if (!repeat && (kind == Rules.Kind.SOCIAL || now - fallbackAt > 4000)) {
      Session.addAttempt(this);
      lastCounted = pkg;
      lastCountedAt = now;
    }
    Log.i("LockInGuard", "escape attempt: " + pkg + " (" + kind + ")");

    if (kind == Rules.Kind.SOCIAL) {
      Session.vibratePattern(this, new long[] {0, 400, 120, 400});
      open(BlockActivity.class, Rules.label(pkg)); // covers the app directly
    } else {
      Session.vibrate(this, 250);
      open(MainActivity.class, null);
    }
    nag(now, 1, kind == Rules.Kind.SOCIAL ? Rules.label(pkg) : null);
  }

  /**
   * Until Lock In is back in front: buzz every 2 s and pull you back (up to 30 s).
   * First retry: if Android didn't let us come to the front, leave via Home (always allowed); Home then bounces back.
   */
  private void nag(long reactedAt, int round, String blocked) {
    h.postDelayed(() -> {
      if (!Session.active(this) || Session.shownAt >= reactedAt || round > 15) return;
      Session.vibrate(this, 300);
      if (round == 1) {
        Log.i("LockInGuard", "fallback: Home");
        fallbackAt = SystemClock.elapsedRealtime();
        performGlobalAction(GLOBAL_ACTION_HOME);
      } else {
        open(blocked != null ? BlockActivity.class : MainActivity.class, blocked);
      }
      nag(reactedAt, round + 1, blocked);
    }, round == 1 ? 1500 : 2000);
  }

  private void open(Class<?> cls, String blocked) {
    Intent i = new Intent(this, cls).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
    if (blocked != null) i.putExtra("blocked", blocked);
    try { startActivity(i); } catch (Exception ignored) { /* needs "Display over other apps" on newer Android */ }
  }

  @Override
  public void onInterrupt() {}
}
