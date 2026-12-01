package app.lockin.guard;

/** Pure decisions (no Android imports) so they can be tested on the PC. */
public final class Rules {
  private Rules() {}

  public enum Kind { OWN, ALLOWED, SOCIAL, OTHER }

  /** package → name shown on the block screen */
  static final String[][] SOCIAL = {
    {"com.zhiliaoapp.musically", "TikTok"}, {"com.ss.android.ugc.trill", "TikTok"}, {"com.zhiliaoapp.musically.go", "TikTok Lite"},
    {"com.facebook.katana", "Facebook"}, {"com.facebook.lite", "Facebook Lite"},
    {"com.instagram.android", "Instagram"}, {"com.instagram.lite", "Instagram Lite"},
    {"com.google.android.youtube", "YouTube"}, {"com.twitter.android", "X"},
    {"com.reddit.frontpage", "Reddit"}, {"com.snapchat.android", "Snapchat"},
    {"com.pinterest", "Pinterest"}, {"com.facebook.orca", "Messenger"},
  };

  /** Never interrupt calls, the lock screen, the keyboard or system/permission dialogs. */
  static final String[] ALLOWED_PARTS = {
    "systemui", "inputmethod", "keyboard", "incallui", "dialer", "telecom", "com.android.phone",
    "contacts", "permissioncontroller", "packageinstaller", "deskclock", "alarm",
  };

  public static Kind classify(String pkg, String own) {
    if (pkg == null || pkg.isEmpty()) return Kind.ALLOWED;
    if (pkg.equals(own)) return Kind.OWN;
    if (pkg.equals("android")) return Kind.ALLOWED; // system dialogs (power menu, choosers)
    for (String[] s : SOCIAL) if (s[0].equals(pkg)) return Kind.SOCIAL;
    for (String part : ALLOWED_PARTS) if (pkg.contains(part)) return Kind.ALLOWED;
    return Kind.OTHER;
  }

  public static String label(String pkg) {
    for (String[] s : SOCIAL) if (s[0].equals(pkg)) return s[1];
    return "another app";
  }

  public static long remaining(long end, long now) {
    return Math.max(0, end - now);
  }

  public static String mmss(long ms) {
    long s = (ms + 999) / 1000;
    return String.format("%02d:%02d", s / 60, s % 60);
  }

  /** Minutes allowed for a session: 1–180, default 25. */
  public static int minutes(String q) {
    try {
      int m = Integer.parseInt(q);
      return m >= 1 && m <= 180 ? m : 25;
    } catch (Exception e) {
      return 25;
    }
  }

  /** Only send results back to the Lock In web app, never to an arbitrary site from a link. */
  public static boolean safeReturn(String url) {
    return url != null && (url.startsWith("https://rencejii.github.io/lockin-2027/") || url.startsWith("http://localhost:8080/"));
  }

  public static String doneUrl(String ret, long start, int minutesDone, int attempts) {
    String base = ret.contains("#") ? ret.substring(0, ret.indexOf('#')) : ret;
    return base + "#guard-done?s=" + start + "&m=" + minutesDone + "&a=" + attempts;
  }
}
