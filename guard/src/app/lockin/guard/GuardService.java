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
  private long lastAct = 0, fallbackAt = 0;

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
    // the Home screen right after our own fallback isn't a new attempt; a social app always is
    if (kind == Rules.Kind.SOCIAL || now - fallbackAt > 4000) Session.addAttempt(this);
    Log.i("LockInGuard", "escape attempt: " + pkg + " (" + kind + ")");

    if (kind == Rules.Kind.SOCIAL) {
      Session.vibratePattern(this, new long[] {0, 400, 120, 400});
      open(BlockActivity.class, Rules.label(pkg)); // covers the app directly
    } else {
      Session.vibrate(this, 250);
      open(MainActivity.class, null);
    }
    // If Android didn't let us come to the front, leave via Home (always allowed); Home then bounces back here.
    final long reactedAt = now;
    h.postDelayed(() -> {
      if (Session.active(this) && Session.shownAt < reactedAt) {
        Log.i("LockInGuard", "fallback: Home");
        fallbackAt = SystemClock.elapsedRealtime();
        performGlobalAction(GLOBAL_ACTION_HOME);
      }
    }, 1500);
  }

  private void open(Class<?> cls, String blocked) {
    Intent i = new Intent(this, cls).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
    if (blocked != null) i.putExtra("blocked", blocked);
    try { startActivity(i); } catch (Exception ignored) { /* needs "Display over other apps" on newer Android */ }
  }

  @Override
  public void onInterrupt() {}
}
