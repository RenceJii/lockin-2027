import app.lockin.guard.Rules;
import app.lockin.guard.Rules.Kind;

/** Run with: java -cp build\test RulesTest   (build.ps1 does this) */
public class RulesTest {
  static int pass, fail;

  static void eq(String name, Object got, Object want) {
    if (String.valueOf(got).equals(String.valueOf(want))) pass++;
    else { fail++; System.out.println("FAIL " + name + ": got " + got + ", want " + want); }
  }

  public static void main(String[] a) {
    String own = "app.lockin.guard";
    eq("own", Rules.classify(own, own), Kind.OWN);
    eq("tiktok", Rules.classify("com.zhiliaoapp.musically", own), Kind.SOCIAL);
    eq("facebook", Rules.classify("com.facebook.katana", own), Kind.SOCIAL);
    eq("instagram", Rules.classify("com.instagram.android", own), Kind.SOCIAL);
    eq("youtube", Rules.classify("com.google.android.youtube", own), Kind.SOCIAL);
    eq("huawei launcher bounces", Rules.classify("com.huawei.android.launcher", own), Kind.OTHER);
    eq("pixel launcher bounces", Rules.classify("com.google.android.apps.nexuslauncher", own), Kind.OTHER);
    eq("browser bounces", Rules.classify("com.huawei.browser", own), Kind.OTHER);
    eq("settings bounces", Rules.classify("com.android.settings", own), Kind.OTHER);
    eq("lock screen ok", Rules.classify("com.android.systemui", own), Kind.ALLOWED);
    eq("huawei keyboard ok", Rules.classify("com.huawei.ohos.inputmethod", own), Kind.ALLOWED);
    eq("gboard ok", Rules.classify("com.google.android.inputmethod.latin", own), Kind.ALLOWED);
    eq("incoming call ok", Rules.classify("com.android.incallui", own), Kind.ALLOWED);
    eq("huawei dialer ok", Rules.classify("com.android.contacts", own), Kind.ALLOWED);
    eq("permission dialog ok", Rules.classify("com.google.android.permissioncontroller", own), Kind.ALLOWED);
    eq("system dialog ok", Rules.classify("android", own), Kind.ALLOWED);
    eq("null ok", Rules.classify(null, own), Kind.ALLOWED);
    eq("label", Rules.label("com.instagram.android"), "Instagram");
    eq("label other", Rules.label("com.x.y"), "another app");
    eq("mmss", Rules.mmss(25 * 60000), "25:00");
    eq("mmss rounds up", Rules.mmss(61001), "01:02");
    eq("remaining never negative", Rules.remaining(100, 200), 0);
    eq("minutes ok", Rules.minutes("50"), 50);
    eq("minutes junk", Rules.minutes("abc"), 25);
    eq("minutes too big", Rules.minutes("9999"), 25);
    eq("safe return", Rules.safeReturn("https://rencejii.github.io/lockin-2027/"), true);
    eq("unsafe return", Rules.safeReturn("https://evil.example/"), false);
    eq("doneUrl", Rules.doneUrl("https://rencejii.github.io/lockin-2027/#today", 123, 25, 2),
       "https://rencejii.github.io/lockin-2027/#guard-done?s=123&m=25&a=2");
    System.out.println(pass + " passed, " + fail + " failed");
    if (fail > 0) System.exit(1);
  }
}
