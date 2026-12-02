package app.lockin.guard;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.view.Gravity;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/**
 * The Lock In app: your Lock In screens (same site, same account, auto-updating) without a browser.
 * 🔒 Lock In starts the native focus lock (MainActivity); the result comes back here.
 */
public class WebActivity extends Activity {
  static final String SITE = "https://rencejii.github.io/lockin-2027/";

  private final Handler h = new Handler(Looper.getMainLooper());
  private WebView web;
  private View splash;
  private ValueCallback<Uri[]> fileCallback;

  @Override
  protected void onCreate(Bundle b) {
    super.onCreate(b);
    getWindow().setStatusBarColor(MainActivity.BG);
    getWindow().setNavigationBarColor(MainActivity.BG);

    web = new WebView(this);
    web.setBackgroundColor(MainActivity.BG);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true); // saved data + offline sync cache
    s.setMediaPlaybackRequiresUserGesture(true);
    web.addJavascriptInterface(new Bridge(), "LockInApp");
    web.setWebViewClient(new WebViewClient() {
      @Override
      public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        String url = r.getUrl().toString();
        if (url.startsWith(SITE) && !url.endsWith(".apk")) return false; // our screens stay in the app
        try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (Exception ignored) {}
        return true; // anything else opens outside
      }

    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override // screen errors show up in the phone log (adb logcat -s LockInWeb)
      public boolean onConsoleMessage(android.webkit.ConsoleMessage m) {
        android.util.Log.i("LockInWeb", m.message() + " @" + m.lineNumber());
        return true;
      }

      @Override // Settings → Restore backup: pick the file
      public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (fileCallback != null) fileCallback.onReceiveValue(null);
        fileCallback = cb;
        try { startActivityForResult(p.createIntent(), 1); } catch (Exception e) { fileCallback = null; return false; }
        return true;
      }
    });

    FrameLayout root = new FrameLayout(this);
    root.addView(web);
    splash = buildSplash();
    root.addView(splash);
    setContentView(root);

    String hash = getIntent().getStringExtra("hash");
    if (b != null) web.restoreState(b);
    else web.loadUrl(SITE + (hash != null ? "#" + hash : ""));
    h.postDelayed(this::hideSplash, 8000); // very slow start: don't keep the splash forever
  }

  /** Logo, name and your line on dark: shown instantly when the app opens, fades out once your screens load. */
  private View buildSplash() {
    float d = getResources().getDisplayMetrics().density;
    LinearLayout l = new LinearLayout(this);
    l.setOrientation(LinearLayout.VERTICAL);
    l.setGravity(Gravity.CENTER);
    l.setBackgroundColor(MainActivity.BG);
    l.setClickable(true); // nothing behind it can be tapped while it shows

    ImageView logo = new ImageView(this);
    logo.setImageResource(R.drawable.logo);
    l.addView(logo, new LinearLayout.LayoutParams((int) (112 * d), (int) (112 * d)));

    TextView name = new TextView(this);
    name.setText("Lock In");
    name.setTextColor(MainActivity.TX);
    name.setTextSize(32);
    name.setTypeface(Typeface.DEFAULT_BOLD);
    name.setGravity(Gravity.CENTER);
    name.setPadding(0, (int) (18 * d), 0, 0);
    l.addView(name);

    TextView tag = new TextView(this);
    tag.setText("Become the 2027 version of you.");
    tag.setTextColor(MainActivity.MUTE);
    tag.setTextSize(15);
    tag.setGravity(Gravity.CENTER);
    l.addView(tag);
    return l;
  }

  private void hideSplash() {
    if (splash == null || splash.getVisibility() != View.VISIBLE || splash.getAlpha() < 1f) return;
    splash.animate().alpha(0f).setStartDelay(250).setDuration(300).withEndAction(() -> splash.setVisibility(View.GONE)).start();
  }

  /** Back from a focus session: the screens save it (minutes + escape attempts) and show Today. */
  @Override
  protected void onNewIntent(Intent i) {
    super.onNewIntent(i);
    String hash = i.getStringExtra("hash");
    android.util.Log.i("LockInWeb", "session result: " + hash);
    if (hash != null) web.evaluateJavascript("location.hash=" + JSONObject.quote(hash), null);
  }

  @Override
  protected void onResume() {
    super.onResume();
    web.onResume();
    web.evaluateJavascript("window.dispatchEvent(new Event('focus'))", null); // back in front: new day? refresh

    // a session still running (e.g. you came back via the launcher): go straight back to the lock
    if (Session.active(this)) startActivity(new Intent(this, MainActivity.class));
  }

  @Override
  protected void onPause() {
    web.onPause();
    super.onPause();
  }

  @Override
  protected void onSaveInstanceState(Bundle out) {
    super.onSaveInstanceState(out);
    web.saveState(out);
  }

  @Override
  protected void onActivityResult(int req, int res, Intent data) {
    if (req == 1 && fileCallback != null) {
      fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
      fileCallback = null;
    }
  }

  @Override
  public void onBackPressed() {
    if (web.canGoBack()) web.goBack(); // closes open sheets / goes to the previous tab
    else super.onBackPressed();
  }

  /** What the screens can ask the phone to do (window.LockInApp in JavaScript). */
  final class Bridge {
    /** Your Today screen has been drawn: fade the splash out. */
    @JavascriptInterface
    public void ready() {
      h.post(WebActivity.this::hideSplash);
    }

    @JavascriptInterface
    public void focus(int minutes) {
      h.post(() -> startActivity(new Intent(WebActivity.this, MainActivity.class).putExtra("minutes", minutes)));
    }

    /** Saves a backup into the phone's Download folder; returns where, or "" if it failed. */
    @JavascriptInterface
    public String saveFile(String name, String text) {
      String safe = name.replaceAll("[^A-Za-z0-9._-]", "_");
      byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
      try {
        if (Build.VERSION.SDK_INT >= 29) {
          ContentValues v = new ContentValues();
          v.put(MediaStore.Downloads.DISPLAY_NAME, safe);
          v.put(MediaStore.Downloads.MIME_TYPE, "application/json");
          Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
          try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(bytes); }
          return "Download/" + safe;
        }
        File f = new File(getExternalFilesDir(null), safe);
        try (FileOutputStream o = new FileOutputStream(f)) { o.write(bytes); }
        return f.getPath();
      } catch (Exception e) {
        return "";
      }
    }
  }
}
