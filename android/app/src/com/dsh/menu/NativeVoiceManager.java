package com.dsh.menu;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import java.util.ArrayList;

/** v3.155 拆自 MainActivity：语音识别桥接管理器。 */
final class NativeVoiceManager {
    private final MainActivity host;
    private SpeechRecognizer speechRecognizer;
    private boolean permissionAsked = false;

    NativeVoiceManager(MainActivity host) { this.host = host; }

    void start() {
        try {
            if (Build.VERSION.SDK_INT < 8 || !SpeechRecognizer.isRecognitionAvailable(host)) {
                host.notifyJs("onVoiceError", "unavailable");
                return;
            }
            if (host.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                if (permissionAsked) {
                    host.notifyJs("onVoiceError", "denied");
                    return;
                }
                permissionAsked = true;
                host.requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1009);
                return;
            }
            stop();
            speechRecognizer = SpeechRecognizer.createSpeechRecognizer(host);
            speechRecognizer.setRecognitionListener(new android.speech.RecognitionListener() {
                public void onReadyForSpeech(android.os.Bundle params) { }
                public void onBeginningOfSpeech() { }
                public void onRmsChanged(float rmsdB) { }
                public void onBufferReceived(byte[] buffer) { }
                public void onEndOfSpeech() { }
                public void onEvent(int eventType, android.os.Bundle params) { }
                public void onPartialResults(android.os.Bundle partialResults) { }
                public void onResults(android.os.Bundle results) {
                    String text = "";
                    try {
                        ArrayList<String> list = results == null ? null : results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                        if (list != null && !list.isEmpty() && list.get(0) != null) text = list.get(0);
                    } catch (Throwable ignored) { /* ignore */ }
                    host.notifyJs("onVoiceResult", text);
                }
                public void onError(int error) {
                    String reason = (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) ? "denied" : ("error_" + error);
                    host.notifyJs("onVoiceError", reason);
                }
            });
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "zh-CN");
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
            speechRecognizer.startListening(intent);
        } catch (Throwable e) {
            host.notifyJs("onVoiceError", "unavailable");
        }
    }

    void stop() {
        try {
            if (speechRecognizer != null) {
                speechRecognizer.stopListening();
                speechRecognizer.destroy();
            }
        } catch (Throwable ignored) { /* ignore */ }
        speechRecognizer = null;
    }
}
