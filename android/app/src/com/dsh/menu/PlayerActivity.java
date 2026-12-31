package com.dsh.menu;

import android.annotation.TargetApi;
import android.app.Activity;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.PlaybackParams;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.DisplayCutout;
import android.view.Gravity;
import android.view.Surface;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.SeekBar;
import android.widget.TextView;
import android.widget.Toast;

import java.util.Locale;

/**
 * 原生视频播放器（系统 MediaPlayer，无第三方依赖）。
 *
 * 修复点：
 * - 全屏按钮始终在底部面板中，进入全屏不会隐藏出口；
 * - 返回键优先退出全屏；
 * - 通过 WindowInsets 动态处理状态栏、导航栏、刘海安全区；
 * - onStop 自动暂停，避免后台偷偷播放；
 * - Manifest 配置 configChanges，旋转不重建 Activity。
 */
public class PlayerActivity extends Activity implements SurfaceHolder.Callback {

    public static final String EXTRA_SOURCE = "video_source";
    public static final String EXTRA_TITLE = "video_title";

    private FrameLayout root;
    private SurfaceView surfaceView;
    private LinearLayout topBar;
    private LinearLayout bottomBar;
    private ProgressBar buffering;
    private TextView titleView;
    private TextView currentView;
    private TextView totalView;
    private SeekBar seekBar;
    private Button playButton;
    private Button speedButton;
    private Button fullscreenButton;

    private MediaPlayer player;
    private boolean prepared = false;
    private boolean surfaceReady = false;
    private boolean pendingStart = false;
    private boolean userSeeking = false;
    private boolean fullscreen = false;
    private int durationMs = 0;
    private int videoWidth = 0;
    private int videoHeight = 0;
    private float speed = 1f;
    private int speedIndex = 2;
    private WindowInsets lastInsets;

    private final String[] speedLabels = {"0.5", "0.75", "1.0", "1.25", "1.5", "2.0"};
    private final float[] speedValues = {0.5f, 0.75f, 1f, 1.25f, 1.5f, 2f};

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable ticker = new Runnable() {
        @Override
        public void run() {
            updateProgress();
            handler.postDelayed(this, 500);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setVolumeControlStream(android.media.AudioManager.STREAM_MUSIC);

        buildUi();
        setupEdgeToEdge();

        root.setOnApplyWindowInsetsListener((v, insets) -> {
            lastInsets = insets;
            applyInsets(insets);
            return insets;
        });
        root.addOnLayoutChangeListener((v, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom) -> {
            if (videoWidth > 0 && videoHeight > 0) adjustAspect(videoWidth, videoHeight);
        });
        root.requestApplyInsets();

        surfaceView.getHolder().addCallback(this);
        setupControls();
        handler.post(ticker);
        openVideo(getIntent());
    }

    /* ------------------------------------------------------------------ UI */

    private void buildUi() {
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        surfaceView = new SurfaceView(this);
        root.addView(surfaceView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        buffering = new ProgressBar(this);
        buffering.setVisibility(View.GONE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            buffering.getIndeterminateDrawable().setTint(Color.WHITE);
        }
        FrameLayout.LayoutParams bufferingParams = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        root.addView(buffering, bufferingParams);

        topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setBackgroundColor(0x66000000);

        Button back = new Button(this);
        styleButton(back);
        back.setText(getString(R.string.native_player_back));
        back.setOnClickListener(v -> onBackPressed());
        topBar.addView(back, new LinearLayout.LayoutParams(PlayerUiUtil.dp(this, 76), PlayerUiUtil.dp(this, 40)));

        titleView = new TextView(this);
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(14);
        titleView.setSingleLine(true);
        titleView.setEllipsize(android.text.TextUtils.TruncateAt.END);
        titleView.setPadding(PlayerUiUtil.dp(this, 8), 0, PlayerUiUtil.dp(this, 12), 0);
        topBar.addView(titleView, new LinearLayout.LayoutParams(0, PlayerUiUtil.dp(this, 40), 1f));

        root.addView(topBar, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.TOP));

        bottomBar = new LinearLayout(this);
        bottomBar.setOrientation(LinearLayout.VERTICAL);
        bottomBar.setBackgroundColor(0x99000000);

        LinearLayout seekRow = new LinearLayout(this);
        seekRow.setOrientation(LinearLayout.HORIZONTAL);
        seekRow.setGravity(Gravity.CENTER_VERTICAL);

        currentView = timeLabel();
        seekRow.addView(currentView, new LinearLayout.LayoutParams(PlayerUiUtil.dp(this, 46), PlayerUiUtil.dp(this, 32)));

        seekBar = new SeekBar(this);
        seekBar.setMax(1000);
        seekBar.setProgress(0);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            seekBar.getProgressDrawable().setTint(Color.WHITE);
            if (seekBar.getThumb() != null) seekBar.getThumb().setTint(Color.WHITE);
        }
        seekRow.addView(seekBar, new LinearLayout.LayoutParams(0, PlayerUiUtil.dp(this, 32), 1f));

        totalView = timeLabel();
        seekRow.addView(totalView, new LinearLayout.LayoutParams(PlayerUiUtil.dp(this, 46), PlayerUiUtil.dp(this, 32)));

        bottomBar.addView(seekRow, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        LinearLayout controlRow = new LinearLayout(this);
        controlRow.setOrientation(LinearLayout.HORIZONTAL);
        controlRow.setGravity(Gravity.CENTER_VERTICAL);

        playButton = new Button(this);
        styleButton(playButton);
        playButton.setText(getString(R.string.native_player_pause));
        controlRow.addView(playButton, new LinearLayout.LayoutParams(PlayerUiUtil.dp(this, 64), PlayerUiUtil.dp(this, 40)));

        speedButton = new Button(this);
        styleButton(speedButton);
        speedButton.setText(speedLabels[speedIndex] + "x");
        controlRow.addView(speedButton, new LinearLayout.LayoutParams(PlayerUiUtil.dp(this, 64), PlayerUiUtil.dp(this, 40)));

        View spacer = new View(this);
        controlRow.addView(spacer, new LinearLayout.LayoutParams(0, 1, 1f));

        fullscreenButton = new Button(this);
        styleButton(fullscreenButton);
        fullscreenButton.setText(getString(R.string.native_player_fullscreen));
        controlRow.addView(fullscreenButton, new LinearLayout.LayoutParams(PlayerUiUtil.dp(this, 80), PlayerUiUtil.dp(this, 40)));

        bottomBar.addView(controlRow, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        root.addView(bottomBar, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));

        setContentView(root);
    }

    private TextView timeLabel() {
        TextView view = new TextView(this);
        view.setTextColor(Color.WHITE);
        view.setTextSize(11);
        view.setGravity(Gravity.CENTER);
        view.setText("00:00");
        return view;
    }

    private void styleButton(Button button) {
        button.setAllCaps(false);
        button.setTextColor(Color.WHITE);
        button.setTextSize(13);
        button.setBackgroundColor(Color.TRANSPARENT);
        button.setMinWidth(0);
        button.setMinimumWidth(0);
        button.setMinHeight(0);
        button.setMinimumHeight(0);
        button.setPadding(PlayerUiUtil.dp(this, 8), 0, PlayerUiUtil.dp(this, 8), 0);
        button.setStateListAnimator(null);
    }

    private void setupEdgeToEdge() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
    }

    private void applyInsets(WindowInsets insets) {
        if (insets == null) return;
        int left = insets.getSystemWindowInsetLeft();
        int right = insets.getSystemWindowInsetRight();
        int top = insets.getSystemWindowInsetTop();
        int bottom = insets.getSystemWindowInsetBottom();

        if (Build.VERSION.SDK_INT >= 28) {
            DisplayCutout cutout = insets.getDisplayCutout();
            if (cutout != null) {
                left = Math.max(left, cutout.getSafeInsetLeft());
                right = Math.max(right, cutout.getSafeInsetRight());
                top = Math.max(top, cutout.getSafeInsetTop());
                bottom = Math.max(bottom, cutout.getSafeInsetBottom());
            }
        }
        if (fullscreen) {
            top = 0;
            bottom = 0;
        }
        topBar.setPadding(left + PlayerUiUtil.dp(this, 12), top + PlayerUiUtil.dp(this, 8), right + PlayerUiUtil.dp(this, 12), PlayerUiUtil.dp(this, 8));
        bottomBar.setPadding(left + PlayerUiUtil.dp(this, 12), PlayerUiUtil.dp(this, 8), right + PlayerUiUtil.dp(this, 12), bottom + PlayerUiUtil.dp(this, 10));
    }

    /* -------------------------------------------------------------- player */

    private void openVideo(Intent intent) {
        String source = intent == null ? null : intent.getStringExtra(EXTRA_SOURCE);
        String title = intent == null ? null : intent.getStringExtra(EXTRA_TITLE);
        if (source == null || source.isEmpty()) {
            Toast.makeText(this, getString(R.string.native_player_no_source), Toast.LENGTH_SHORT).show();
            finish();
            return;
        }
        titleView.setText(title == null || title.isEmpty() ? getString(R.string.native_player_video) : title);

        try {
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MOVIE)
                    .build());
            if (source.startsWith("content://") || source.startsWith("file://")) {
                player.setDataSource(this, Uri.parse(source));
            } else {
                player.setDataSource(source);
            }
            Surface surface = surfaceView.getHolder().getSurface();
            if (surface != null && surface.isValid()) {
                player.setSurface(surface);
            }
            player.setOnPreparedListener(mp -> {
                prepared = true;
                durationMs = Math.max(0, mp.getDuration());
                seekBar.setMax(1000);
                totalView.setText(PlayerUiUtil.formatTime(durationMs));
                buffering.setVisibility(View.GONE);
                Surface s = surfaceView.getHolder().getSurface();
                if (surfaceReady && s != null && s.isValid()) {
                    try { mp.setSurface(s); } catch (Exception ignored) { }
                    mp.start();
                    applySpeed();
                    playButton.setText(getString(R.string.native_player_pause));
                } else {
                    // 等 Surface 就绪后再起播，避免首帧黑屏/无画面
                    pendingStart = true;
                    buffering.setVisibility(View.VISIBLE);
                    playButton.setText(getString(R.string.native_player_play));
                }
                updateProgress();
            });
            player.setOnCompletionListener(mp -> {
                playButton.setText(getString(R.string.native_player_replay));
                seekBar.setProgress(1000);
            });
            player.setOnInfoListener((mp, what, extra) -> {
                if (what == MediaPlayer.MEDIA_INFO_BUFFERING_START) {
                    buffering.setVisibility(View.VISIBLE);
                } else if (what == MediaPlayer.MEDIA_INFO_BUFFERING_END ||
                        what == MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START) {
                    buffering.setVisibility(View.GONE);
                }
                return false;
            });
            player.setOnVideoSizeChangedListener((mp, width, height) -> {
                videoWidth = width;
                videoHeight = height;
                adjustAspect(width, height);
            });
            player.setOnErrorListener((mp, what, extra) -> {
                Toast.makeText(PlayerActivity.this, getString(R.string.native_player_fail_fmt, what), Toast.LENGTH_LONG).show();
                finish();
                return true;
            });
            player.prepareAsync();
            buffering.setVisibility(View.VISIBLE);
        } catch (Exception e) {
            Toast.makeText(this, getString(R.string.native_player_open_fail_fmt, e.getMessage()), Toast.LENGTH_LONG).show();
            finish();
        }
    }

    private void setupControls() {
        playButton.setOnClickListener(v -> {
            if (player == null || !prepared) return;
            try {
                if (player.isPlaying()) {
                    player.pause();
                    playButton.setText(getString(R.string.native_player_play));
                } else {
                    if (durationMs > 0 && player.getCurrentPosition() >= durationMs - 200) {
                        player.seekTo(0);
                    }
                    player.start();
                    applySpeed();
                    playButton.setText(getString(R.string.native_player_pause));
                }
            } catch (Exception e) {
                Toast.makeText(this, getString(R.string.native_player_control_fail_fmt, e.getMessage()), Toast.LENGTH_SHORT).show();
            }
        });

        speedButton.setOnClickListener(v -> {
            speedIndex = (speedIndex + 1) % speedValues.length;
            speed = speedValues[speedIndex];
            speedButton.setText(speedLabels[speedIndex] + "x");
            if (player != null && prepared && player.isPlaying()) applySpeed();
        });

        fullscreenButton.setOnClickListener(v -> setFullscreen(!fullscreen));

        seekBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar bar, int progress, boolean fromUser) {
                if (fromUser) currentView.setText(PlayerUiUtil.formatTime((int) (durationMs * progress / 1000f)));
            }

            @Override
            public void onStartTrackingTouch(SeekBar bar) {
                userSeeking = true;
            }

            @Override
            public void onStopTrackingTouch(SeekBar bar) {
                userSeeking = false;
                if (player != null && prepared) {
                    try {
                        player.seekTo((int) (durationMs * bar.getProgress() / 1000f));
                    } catch (Exception ignored) {
                    }
                }
            }
        });
    }

    private void applySpeed() {
        if (player == null || !prepared) return;
        try {
            PlaybackParams params = player.getPlaybackParams();
            params.setSpeed(speed);
            player.setPlaybackParams(params);
        } catch (Exception ignored) {
            // 某些设备/编码不支持变速，保持原速，不影响播放
        }
    }

    private void updateProgress() {
        if (player == null || !prepared) return;
        try {
            if (!userSeeking) {
                int position = player.getCurrentPosition();
                int total = durationMs > 0 ? durationMs : player.getDuration();
                if (total > 0) seekBar.setProgress((int) (position * 1000L / total));
                currentView.setText(PlayerUiUtil.formatTime(position));
                totalView.setText(PlayerUiUtil.formatTime(total));
            }
        } catch (Exception ignored) {
        }
    }

    private void adjustAspect(int width, int height) {
        if (width <= 0 || height <= 0) return;
        int rootWidth = root.getWidth();
        int rootHeight = root.getHeight();
        if (rootWidth <= 0 || rootHeight <= 0) {
            root.post(() -> adjustAspect(width, height));
            return;
        }
        float scale = Math.min((float) rootWidth / width, (float) rootHeight / height);
        int targetWidth = Math.max(1, Math.round(width * scale));
        int targetHeight = Math.max(1, Math.round(height * scale));
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(targetWidth, targetHeight);
        params.gravity = Gravity.CENTER;
        surfaceView.setLayoutParams(params);
    }

    /* ----------------------------------------------------------- fullscreen */

    private void setFullscreen(boolean full) {
        fullscreen = full;
        if (Build.VERSION.SDK_INT >= 30) {
            setBars30(full);
        } else {
            setBarsLegacy(full);
        }
        setRequestedOrientation(full
                ? android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                : android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        // 关键：全屏按钮属于 bottomBar，不能把 bottomBar / 按钮隐藏，否则无法退出全屏
        fullscreenButton.setText(getString(full ? R.string.native_player_exit_fullscreen : R.string.native_player_fullscreen));
        if (lastInsets != null) applyInsets(lastInsets);
        root.postDelayed(() -> root.requestApplyInsets(), 120);
    }

    @TargetApi(30)
    private void setBars30(boolean full) {
        WindowInsetsController controller = getWindow().getInsetsController();
        if (controller == null) {
            setBarsLegacy(full);
            return;
        }
        if (full) {
            controller.hide(WindowInsets.Type.systemBars());
            controller.setSystemBarsBehavior(
                    WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        } else {
            controller.show(WindowInsets.Type.systemBars());
        }
    }

    private void setBarsLegacy(boolean full) {
        int flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN;
        if (full) {
            flags |= View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
        }
        getWindow().getDecorView().setSystemUiVisibility(flags);
    }

    /* ------------------------------------------------------------ lifecycle */

    @Override
    public void onBackPressed() {
        if (fullscreen) {
            setFullscreen(false);
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onStop() {
        // 切到后台暂停，避免音频继续播放
        if (player != null && player.isPlaying()) {
            try {
                player.pause();
                playButton.setText(getString(R.string.native_player_play));
            } catch (Exception ignored) {
            }
        }
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(ticker);
        if (player != null) {
            try { player.release(); } catch (Exception ignored) { }
            player = null;
        }
        super.onDestroy();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        root.post(() -> {
            if (videoWidth > 0 && videoHeight > 0) adjustAspect(videoWidth, videoHeight);
        });
    }

    /* --------------------------------------------------------- surface callbacks */

    @Override
    public void surfaceCreated(SurfaceHolder holder) {
        surfaceReady = true;
        if (player != null) {
            try { player.setSurface(holder.getSurface()); } catch (Exception ignored) { }
            if (prepared && pendingStart) {
                pendingStart = false;
                try {
                    player.start();
                    applySpeed();
                    playButton.setText(getString(R.string.native_player_pause));
                    buffering.setVisibility(View.GONE);
                } catch (Exception ignored) { }
            }
        }
    }

    @Override
    public void surfaceChanged(SurfaceHolder holder, int format, int width, int height) {
    }

    @Override
    public void surfaceDestroyed(SurfaceHolder holder) {
        surfaceReady = false;
        pendingStart = false;
        if (player != null) {
            try { player.setSurface(null); } catch (Exception ignored) { }
        }
    }

    /* ------------------------------------------------------------- helpers */


}
