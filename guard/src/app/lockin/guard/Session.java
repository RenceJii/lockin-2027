package app.lockin.guard;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.VibrationEffect;
import android.os.Vibrator;

/** The running focus session, saved so it survives the app being closed or the phone restarting. */
final class Session {
  private Session() {}

  /** When one of Guard's screens last came to the front (same process as the service). */
  static volatile long shownAt = 0;

  private static SharedPreferences p(Context c) {
    return c.getSharedPreferences("session", Context.MODE_PRIVATE);
  }

  static void start(Context c, int minutes, String ret) {
    long now = System.currentTimeMillis();
    p(c).edit().putLong("start", now).putLong("end", now + minutes * 60000L).putInt("minutes", minutes)
        .putInt("attempts", 0).putString("ret", Rules.safeReturn(ret) ? ret : "").putBoolean("reported", false).apply();
  }

  /** A session ran (finished or ended early) and its result hasn't been shown/sent yet. */
  static boolean unreported(Context c) {
    return start(c) > 0 && !active(c) && !p(c).getBoolean("reported", true);
  }

  static void markReported(Context c) {
    p(c).edit().putBoolean("reported", true).apply();
  }

  static boolean active(Context c) {
    return Rules.remaining(end(c), System.currentTimeMillis()) > 0;
  }

  static long start(Context c) { return p(c).getLong("start", 0); }
  static long end(Context c) { return p(c).getLong("end", 0); }
  static int minutes(Context c) { return p(c).getInt("minutes", 0); }
  static int attempts(Context c) { return p(c).getInt("attempts", 0); }
  static String ret(Context c) { return p(c).getString("ret", ""); }

  static void addAttempt(Context c) {
    p(c).edit().putInt("attempts", attempts(c) + 1).apply();
  }

  /** Ends now (keeps start/minutes/attempts so the result can be shown and sent). */
  static void stop(Context c) {
    android.util.Log.i("LockInGuard", "session ended early");
    p(c).edit().putLong("end", 0).putLong("stoppedAt", System.currentTimeMillis()).apply();
  }

  /** When the session really ended: its planned end, or the moment it was ended early. */
  static long endedAt(Context c) {
    long end = end(c);
    return end > 0 ? end : p(c).getLong("stoppedAt", start(c));
  }

  static void vibrate(Context c, long ms) {
    Vibrator v = (Vibrator) c.getSystemService(Context.VIBRATOR_SERVICE);
    if (v != null) v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
  }

  static void vibratePattern(Context c, long[] pattern) {
    Vibrator v = (Vibrator) c.getSystemService(Context.VIBRATOR_SERVICE);
    if (v != null) v.vibrate(VibrationEffect.createWaveform(pattern, -1));
  }
}
