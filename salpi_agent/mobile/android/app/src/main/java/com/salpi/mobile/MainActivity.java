package com.salpi.mobile;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.ImageView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

public class MainActivity extends BridgeActivity {
    private static final long MAX_AWAKE_MS = 3 * 60 * 1000;   // 웹이 꺼 주지 못해도 3분 뒤엔 화면 켜짐을 풀어 줌 (배터리)
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable release = () -> setAwake(false);
    private static final long SPLASH_MIN_MS = 1300;   // 스플래시를 적어도 이 시간은 보여 줌
    private FrameLayout splash;
    private long splashAt;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // 스플래시: 웹 첫 화면(시세 보드)이 준비될 때까지 사진이 화면 전체를 덮고 있다가 사라짐 (웹이 SalpiNative.splashDone() 을 부름, 안 불러도 6초 뒤 자동)
        // 사진 맨 아래 로고가 시스템 하단 버튼 줄과 겹치지 않게: 사진은 하단 바 위까지만, 그 아래는 사진 바탕색(연두)으로 채움
        splash = new FrameLayout(this);
        splash.setBackgroundColor(0xFFDDE3D6);
        ImageView img = new ImageView(this);
        img.setImageResource(R.drawable.splash_image);
        img.setScaleType(ImageView.ScaleType.FIT_XY);
        splash.addView(img, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        ViewCompat.setOnApplyWindowInsetsListener(splash, (v, insets) -> {
            FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) img.getLayoutParams();
            lp.bottomMargin = insets.getInsets(WindowInsetsCompat.Type.systemBars()).bottom;
            img.setLayoutParams(lp);
            return insets;
        });
        addContentView(splash, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        splashAt = SystemClock.uptimeMillis();
        handler.postDelayed(this::hideSplash, 10000);   // 웹이 끝났다고 알려 주지 않아도 10초 뒤에는 걷음
        // 안드로이드 15+ 는 화면이 상태바 · 내비게이션 바 아래까지 차서 웹 화면이 그 밑에 깔림 → 웹 화면을 바 안쪽에 둔다 (키보드가 올라오면 그만큼도)
        ViewCompat.setOnApplyWindowInsetsListener(getBridge().getWebView(), (v, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            ViewGroup.MarginLayoutParams lp = (ViewGroup.MarginLayoutParams) v.getLayoutParams();
            lp.setMargins(bars.left, bars.top, bars.right, bars.bottom);
            v.setLayoutParams(lp);
            return WindowInsetsCompat.CONSUMED;
        });
        // 아래 메뉴(홈 · 식자재/마트 · 예측률 · 챗봇): 웹이 뜨는 때마다 assets/appnav.js 를 화면에 넣음 — 웹 배포를 기다리지 않음
        String navJs = readAsset("appnav.js");
        getBridge().setWebViewClient(new BridgeWebViewClient(getBridge()) {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (!navJs.isEmpty() && url != null && url.startsWith("https://jangbaguni-ten.vercel.app")) view.evaluateJavascript(navJs, null);
            }
        });
        // 웹 화면(app.js)이 AI 답변 · 영수증 분석 동안 SalpiNative.keepAwake(true/false) 로 화면이 꺼지지 않게 함
        getBridge().getWebView().addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void splashDone() {
                // 웹 화면 · 챗봇이 다 그려졌다는 신호: 최소 1.3초는 보여 주고 걷음
                runOnUiThread(() -> handler.postDelayed(MainActivity.this::hideSplash, Math.max(0, SPLASH_MIN_MS - (SystemClock.uptimeMillis() - splashAt))));
            }

            @JavascriptInterface
            public void keepAwake(boolean on) {
                runOnUiThread(() -> {
                    setAwake(on);
                    handler.removeCallbacks(release);
                    if (on) handler.postDelayed(release, MAX_AWAKE_MS);
                });
            }
        }, "SalpiNative");
    }

    private void hideSplash() {
        FrameLayout s = splash;
        if (s == null) return;
        splash = null;
        s.animate().alpha(0f).setDuration(250).withEndAction(() -> {
            if (s.getParent() instanceof ViewGroup) ((ViewGroup) s.getParent()).removeView(s);
        }).start();
    }

    private String readAsset(String name) {
        try (InputStream in = getAssets().open(name)) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return "";
        }
    }

    private void setAwake(boolean on) {
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
}
