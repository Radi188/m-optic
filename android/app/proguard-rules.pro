# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Add any project specific keep options here:

# react-native-config reads BuildConfig fields by reflection.
-keep class cross.moptic.app.BuildConfig { *; }

# Nitro Modules (nitro-image, vision-camera, the try-on VTO module): C++ finds
# these classes, fields and methods by name over JNI, so keep them unrenamed.
-keep class com.margelo.nitro.** { *; }
-keep @androidx.annotation.Keep class * { *; }
-keepclassmembers class * { @androidx.annotation.Keep *; }

# MediaPipe Tasks (face landmarker): JNI + protobuf-lite reflection.
-keep class com.google.mediapipe.** { *; }
-keep class * extends com.google.protobuf.GeneratedMessageLite { *; }
-dontwarn com.google.mediapipe.**
-dontwarn com.google.auto.value.**
-dontwarn javax.lang.model.**
-dontwarn com.google.protobuf.**
