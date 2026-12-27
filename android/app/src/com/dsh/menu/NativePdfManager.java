package com.dsh.menu;

import android.app.Activity;
import android.app.ProgressDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.net.Uri;

import java.io.File;

/** v3.156 PDF 书籍导入域：选择、渲染进度、取消与删除，从 MainActivity 迁出。 */
class NativePdfManager {
    private final MainActivity host;
    private volatile boolean cancelled = false;
    private ProgressDialog dialog;

    NativePdfManager(MainActivity host) {
        this.host = host;
    }

    void pick() {
        host.runOnUiThread(new Runnable() {
            public void run() {
                try {
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("application/pdf");
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    host.startActivityForResult(intent, MainActivity.REQ_PDF_BOOK);
                } catch (Throwable e) {
                    host.notifyJsOnUi("onNativePdfImportError", host.getString(R.string.native_pdf_picker_fail));
                }
            }
        });
    }

    void start(final Uri uri) {
        cancelled = false;
        host.runOnUiThread(new Runnable() {
            public void run() {
                try {
                    dialog = ProgressDialog.show(host, host.getString(R.string.native_import_pdf), host.getString(R.string.native_rendering_pages), true, true);
                    dialog.setOnCancelListener(new DialogInterface.OnCancelListener() {
                        public void onCancel(DialogInterface d) {
                            cancelled = true;
                        }
                    });
                } catch (Throwable ignored) { /* 页面可能已关闭 */ }
            }
        });
        new Thread(new Runnable() {
            public void run() {
                render(uri);
            }
        }).start();
    }

    private void render(Uri uri) {
        PdfBookRenderer.render(host, uri, host.mediaDir, new PdfBookRenderer.Callback() {
            public boolean isCancelled() { return cancelled; }
            public void onProgress(int done, int total) {
                host.notifyJsOnUi("onNativePdfImportProgress", String.valueOf(done), String.valueOf(total));
            }
            public void onComplete(final String json) {
                host.runOnUiThread(new Runnable() {
                    public void run() {
                        dismiss();
                        host.notifyJs("onNativePdfBookImported", json);
                        host.toast(host.getString(R.string.native_pdf_rendered));
                    }
                });
            }
            public void onCancel() {
                host.notifyJsOnUi("onNativePdfImportCancelled", "");
                host.runOnUiThread(new Runnable() {
                    public void run() { dismiss(); }
                });
            }
            public void onError(final String message) {
                host.runOnUiThread(new Runnable() {
                    public void run() {
                        dismiss();
                        host.notifyJs("onNativePdfImportError", message == null ? host.getString(R.string.native_pdf_unknown_error) : message);
                    }
                });
            }
        });
    }

    void cancel() {
        cancelled = true;
    }

    void deleteBook(final String id) {
        new Thread(new Runnable() {
            public void run() {
                try {
                    if (id != null && id.matches("[A-Za-z0-9_-]{1,80}")) {
                        host.deleteRecursive(new File(host.mediaDir, "pdfbooks/" + id));
                    }
                } catch (Throwable ignored) { /* ignore */ }
            }
        }).start();
    }

    private void dismiss() {
        try { if (dialog != null) dialog.dismiss(); } catch (Exception ignored) { /* ignore */ }
        dialog = null;
        host.dismissImportDialog();
    }
}
