package app.lockin.guard;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

public class MainActivity extends Activity {
  static final int BG = 0xFF0B0D10, CARD = 0xFF14171C, TX = 0xFFEEF1F5, MUTE = 0xFF8D96A5, ACC = 0xFFC6F432, INK = 0xFF121600;

  private final Handler h = new Handler(Looper.getMainLooper());
  private LinearLayout root;
  private TextView clock, attempts;

  private final Runnable tick = new Runnable() {
    public void run() {
      if (!Session.active(MainActivity.this)) { render(); return; }
      clock.setText(Rules.mmss(Rules.remaining(Session.end(MainActivity.this), System.currentTimeMillis())));
      attempts.setText(attemptsText());
      h.postDelayed(this, 500);
    }
  };

  @Override
  protected void onCreate(Bundle b) {
    super.onCreate(b);
    getWindow().setStatusBarColor(BG);
    getWindow().setNavigationBarColor(BG);
    ScrollView sv = new ScrollView(this);
    sv.setBackgroundColor(BG);
    root = new LinearLayout(this);
    root.setOrientation(LinearLayout.VERTICAL);
    root.setPadding(dp(20), dp(28), dp(20), dp(28));
    sv.addView(root);
    setContentView(sv);
    handleLink(getIntent());
  }

  @Override
  protected void onNewIntent(Intent i) {
    super.onNewIntent(i);
    handleLink(i);
  }

  @Override
  protected void onResume() {
    super.onResume();
    Session.shownAt = android.os.SystemClock.elapsedRealtime();
    // permissions just finished: start the session you asked for before setup
    int pending = Session.takePending(this);
    if (pending > 0 && ready() && !Session.active(this)) { begin(pending); return; }
    render();
  }

  @Override
  public void onWindowFocusChanged(boolean focus) {
    super.onWindowFocusChanged(focus);
    if (focus) pin(); // the reliable moment: Guard is actually on screen
  }

  @Override
  protected void onPause() {
    super.onPause();
    h.removeCallbacks(tick);
  }

  /** Started by the app's 🔒 Lock In button (extra "minutes") or the website's lockinguard://focus?m=25 link. */
  private void handleLink(Intent i) {
    if (i == null || Session.active(this)) return;
    Uri u = i.getData();
    int m = i.getIntExtra("minutes", 0);
    if (m <= 0 && u != null && "focus".equals(u.getHost())) m = Rules.minutes(u.getQueryParameter("m"));
    if (m <= 0) return;
    m = Rules.minutes(String.valueOf(m));
    if (!ready()) { Session.setPending(this, m); return; } // setup first; starts by itself afterwards
    begin(m);
  }

  private void begin(int minutes) {
    Session.start(this, minutes);
    pin(); // also retried in onWindowFocusChanged
    Session.vibrate(this, 60);
    render();
  }

  private void pin() {
    android.app.ActivityManager am = (android.app.ActivityManager) getSystemService(ACTIVITY_SERVICE);
    if (!Session.active(this) || !hasWindowFocus()) return;
    if (am != null && am.getLockTaskModeState() != android.app.ActivityManager.LOCK_TASK_MODE_NONE) return; // already pinned
    try { startLockTask(); } // Android asks you to confirm ("Got it") each time
    catch (Exception e) { android.util.Log.i("LockInGuard", "pin refused: " + e); }
  }

  private void finishSession(boolean early) {
    if (early) Session.stop(this);
    try { stopLockTask(); } catch (Exception ignored) {}
  }

  // ---------- screens ----------
  private void render() {
    h.removeCallbacks(tick);
    root.removeAllViews();
    text("🔒 Lock In", 26, TX, true);

    if (!ready()) { setupScreen(); return; }

    if (Session.active(this)) { runningScreen(); return; }

    // Finished or ended early: always saved to your Lock In history automatically (no "skip" option)
    if (Session.unreported(this)) { finishSession(false); report(); return; }

    gap(6);
    text("Phone down. One thing. While a session runs, opening TikTok, Facebook, Instagram, YouTube or any other app vibrates and brings you back here.", 15, MUTE, false);
    if (Session.start(this) > 0) {
      gap(12);
      int mins = lastMinutes();
      int a = Session.attempts(this);
      text("Last session: " + mins + " min · " + (a == 0 ? "no escape attempts 🔥" : a + " escape attempt" + (a == 1 ? "" : "s")), 15, a == 0 ? ACC : TX, true);
    }
    gap(24);
    for (int m : new int[] {15, 25, 50}) {
      Button b = button(m + " minutes", m == 25);
      b.setOnClickListener(v -> begin(m));
      gap(10);
    }
    gap(18);
    text("Calls and the lock screen always work.", 13, MUTE, false);
  }

  private void runningScreen() {
    gap(40);
    TextView label = text("Locked in", 16, MUTE, false);
    label.setGravity(Gravity.CENTER);
    clock = text("--:--", 72, TX, true);
    clock.setGravity(Gravity.CENTER);
    attempts = text(attemptsText(), 15, MUTE, false);
    attempts.setGravity(Gravity.CENTER);
    gap(48);
    Button end = button("End early", false);
    end.setOnClickListener(v -> confirmEnd());
    h.post(tick);
  }

  private int lastMinutes() {
    return (int) Math.max(0, (Session.endedAt(this) - Session.start(this)) / 60000);
  }

  /** Back to your Today screen inside the app, which saves minutes + escape attempts to your history. */
  private void report() {
    Session.markReported(this);
    Session.vibratePattern(this, new long[] {0, 200, 100, 200});
    startActivity(new Intent(this, WebActivity.class)
        .putExtra("hash", Rules.doneHash(Session.start(this), lastMinutes(), Session.attempts(this)))
        .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP));
    finish();
  }

  private void setupScreen() {
    gap(6);
    text("3 one-time permissions so Lock In can bring you back. It only sees which app is open, never what's on screen.", 15, MUTE, false);
    gap(18);
    step(a11yOn(), "1. Turn on Lock In", "Accessibility → Downloaded/Installed services → Lock In → On",
        () -> startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)));
    step(Settings.canDrawOverlays(this), "2. Allow display over other apps", "Lets Lock In show the 'Locked in' screen",
        () -> startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()))));
    step(batteryOk(), "3. Don't let the phone stop Lock In", "Battery → allow / don't optimize",
        () -> startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()))));
    gap(12);
    text("Huawei: also Settings → Battery → App launch → Lock In → Manage manually (all 3 on).", 13, MUTE, false);
  }

  private void step(boolean done, String title, String hint, Runnable go) {
    LinearLayout card = new LinearLayout(this);
    card.setOrientation(LinearLayout.VERTICAL);
    card.setPadding(dp(16), dp(14), dp(16), dp(14));
    card.setBackground(round(CARD, 16));
    TextView t = new TextView(this);
    t.setText((done ? "✅ " : "⬜ ") + title);
    t.setTextColor(TX);
    t.setTextSize(16);
    t.setTypeface(Typeface.DEFAULT_BOLD);
    TextView s = new TextView(this);
    s.setText(hint);
    s.setTextColor(MUTE);
    s.setTextSize(13);
    card.addView(t);
    card.addView(s);
    if (!done) card.setOnClickListener(v -> { try { go.run(); } catch (Exception e) { startActivity(new Intent(Settings.ACTION_SETTINGS)); } });
    root.addView(card, lp());
    gap(10);
  }

  private void confirmEnd() {
    AlertDialog d = new AlertDialog.Builder(this)
        .setTitle("End early?")
        .setMessage("Breathe. Is this really urgent?")
        .setNegativeButton("Keep going", null)
        .setPositiveButton("End (5)", (x, y) -> { finishSession(true); render(); })
        .create();
    d.setOnShowListener(x -> {
      Button ok = d.getButton(AlertDialog.BUTTON_POSITIVE);
      ok.setEnabled(false);
      for (int i = 1; i <= 5; i++) {
        final int left = 5 - i;
        h.postDelayed(() -> { ok.setText(left == 0 ? "End" : "End (" + left + ")"); ok.setEnabled(left == 0); }, i * 1000L);
      }
    });
    d.show();
  }

  // ---------- checks ----------
  private boolean ready() { return a11yOn() && Settings.canDrawOverlays(this); }

  private boolean a11yOn() {
    String on = Settings.Secure.getString(getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
    return on != null && on.contains(getPackageName() + "/");
  }

  private boolean batteryOk() {
    PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
    return pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());
  }

  private String attemptsText() {
    int a = Session.attempts(this);
    return a == 0 ? "No escape attempts" : "Escape attempts: " + a;
  }

  // ---------- tiny view helpers ----------
  private TextView text(String s, int sp, int color, boolean bold) {
    TextView t = new TextView(this);
    t.setText(s);
    t.setTextSize(sp);
    t.setTextColor(color);
    if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
    root.addView(t, lp());
    return t;
  }

  private Button button(String s, boolean primary) {
    Button b = new Button(this);
    b.setText(s);
    b.setAllCaps(false);
    b.setTextSize(18);
    b.setTextColor(primary ? INK : TX);
    b.setBackground(round(primary ? ACC : CARD, 14));
    b.setMinHeight(dp(56));
    root.addView(b, lp());
    return b;
  }

  private void gap(int d) {
    View v = new View(this);
    root.addView(v, new LinearLayout.LayoutParams(1, dp(d)));
  }

  private LinearLayout.LayoutParams lp() {
    return new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
  }

  private GradientDrawable round(int color, int r) {
    GradientDrawable g = new GradientDrawable();
    g.setColor(color);
    g.setCornerRadius(dp(r));
    return g;
  }

  private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

  @Override
  public void onBackPressed() {
    if (!Session.active(this)) super.onBackPressed(); // during a session Back does nothing
    else Session.vibrate(this, 120);
  }
}
