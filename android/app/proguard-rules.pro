# Keep Activity, JavaScript Bridge interfaces & all methods intact
-keepattributes JavascriptInterface, *Annotation*, Signature, InnerClasses
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.vidsaver.statussaver.MainActivity { *; }
-keep class com.vidsaver.statussaver.MainActivity$StatusBridge { *; }

# Official Google Mobile Ads (AdMob) & Play Services keep rules so Release APK/AAB ads ALWAYS load
-keep class com.google.android.gms.** { *; }
-keep class com.google.ads.** { *; }
-keep interface com.google.android.gms.** { *; }
-keep public class * extends com.google.android.gms.ads.AdListener { *; }
-keep public class * extends com.google.android.gms.ads.FullScreenContentCallback { *; }
-dontwarn com.google.android.gms.**
-dontwarn com.google.ads.**

# Keep AndroidX & JSON classes used by WebView/SAF bridge
-keep class androidx.core.content.FileProvider { *; }
-keep class org.json.** { *; }

# Strip debug logs from release build
-assumenosideeffects class android.util.Log {
    public static int v(...);
    public static int d(...);
    public static int i(...);
}
