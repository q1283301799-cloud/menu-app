# v3.175：APK 体积优化 —— R8 收缩未使用的 ZXing 类并移除死代码，同时保留应用/原生桥接/堆栈行号。
-keepattributes SourceFile,LineNumberTable
-keep class com.dsh.menu.** { *; }
-keep class org.libtorrent4j.** { *; }
-keepnames class com.google.zxing.** { *; }
-keepclassmembers enum * {
    public static **[] values();
    public static ** valueOf(java.lang.String);
}
-dontwarn com.google.zxing.**
-dontwarn org.libtorrent4j.**
