# Keep Capacitor plugins, plugin methods, and WebView JS interfaces
-keep public class * extends com.getcapacitor.Plugin
-keep class com.getcapacitor.** { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
