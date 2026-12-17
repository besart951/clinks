plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

android {
    namespace = "ch.clinks.clinks_mobile"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures { resValues = true }

    defaultConfig {
        // Optional native FCM configuration. The server credential never enters the app.
        if (!System.getenv("CLINKS_FIREBASE_APP_ID").isNullOrBlank()) {
            mapOf(
                "google_app_id" to "CLINKS_FIREBASE_APP_ID",
                "google_api_key" to "CLINKS_FIREBASE_API_KEY",
                "gcm_defaultSenderId" to "CLINKS_FIREBASE_SENDER_ID",
                "project_id" to "CLINKS_FIREBASE_PROJECT_ID",
            ).forEach { (resource, variable) ->
                resValue("string", resource, requireNotNull(System.getenv(variable)) { variable })
            }
        }
        applicationId = "ch.clinks.clinks_mobile"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = maxOf(flutter.minSdkVersion, 26)
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
