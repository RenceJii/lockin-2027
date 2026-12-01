package app.lockin.guard;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Full-screen "Locked in" cover shown when a social app is opened during a session. */
public class BlockActivity extends Activity {
  private final Handler h = new Handler(Looper.getMainLooper());
  private TextView clock;

  private final Runnable tick = new Runnable() {
    public void run() {
      if (!Session.active(BlockActivity.this)) { back(); return; }
      clock.setText(Rules.mmss(Rules.remaining(Session.end(BlockActivity.this), System.currentTimeMillis())) + " left");
      h.postDelayed(this, 500);
    }
  };

  @Override
  protected void onCreate(Bundle b) {
    super.onCreate(b);
    getWindow().setStatusBarColor(MainActivity.BG);
    LinearLayout l = new LinearLayout(this);
    l.setOrientation(LinearLayout.VERTICAL);
    l.setGravity(Gravity.CENTER);
    l.setBackgroundColor(MainActivity.BG);
    int pad = (int) (24 * getResources().getDisplayMetrics().density);
    l.setPadding(pad, pad, pad, pad);

    String app = getIntent().getStringExtra("blocked");
    add(l, "🔒", 64, MainActivity.TX, false);
    add(l, "You're locked in", 28, MainActivity.TX, true);
    add(l, "Not now, " + (app == null ? "that app" : app) + ".", 18, MainActivity.MUTE, false);
    clock = add(l, "", 22, MainActivity.ACC, true);

    Button go = new Button(this);
    go.setText("Back to Lock In");
    go.setAllCaps(false);
    go.setTextSize(18);
    go.setTextColor(MainActivity.INK);
    GradientDrawable g = new GradientDrawable();
    g.setColor(MainActivity.ACC);
    g.setCornerRadius(pad / 2f);
    go.setBackground(g);
    LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, (int) (56 * getResources().getDisplayMetrics().density));
    lp.topMargin = pad * 2;
    l.addView(go, lp);
    go.setOnClickListener(v -> back());
    setContentView(l);
  }

  private TextView add(LinearLayout l, String s, int sp, int color, boolean bold) {
    TextView t = new TextView(this);
    t.setText(s);
    t.setTextSize(sp);
    t.setTextColor(color);
    t.setGravity(Gravity.CENTER);
    if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
    l.addView(t);
    return t;
  }

  private void back() {
    startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT));
    finish();
  }

  @Override protected void onResume() { super.onResume(); Session.shownAt = android.os.SystemClock.elapsedRealtime(); h.post(tick); }
  @Override protected void onPause() { super.onPause(); h.removeCallbacks(tick); }
  @Override public void onBackPressed() { back(); }
}
