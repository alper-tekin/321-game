import java.util.Properties

plugins {
    id("com.android.application")
}

android {
    namespace = "com.alpertekin.ucikibir"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.alpertekin.ucikibir" // mağazaya yüklendikten sonra değiştirilemez
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
        // Oyun ekranlarının sunucuyla konuştuğu sürüm. Sunucudaki public/app.json daha büyük bir minApp verirse
        // uygulama paketteki ekranları bırakır, siteninkileri açar (MainActivity.java).
        buildConfigField("int", "EKRAN_SURUMU", "1")
        // Denemek için: gradlew assembleDebug -Psite=http://localhost:3210
        val site = providers.gradleProperty("site").getOrElse("https://three21-futbol-j61h.onrender.com")
        buildConfigField("String", "SITE", "\"$site\"")
        manifestPlaceholders["siteHost"] = "three21-futbol-j61h.onrender.com"
    }

    // Yayın imzası: android/keystore.properties (git'e girmez) storeFile, storePassword, keyAlias, keyPassword.
    // Dosya yoksa yayın paketi imzasız üretilir.
    val keys = rootProject.file("keystore.properties")
    if (keys.exists()) {
        val props = Properties().apply { keys.inputStream().use { load(it) } }
        signingConfigs.create("release") {
            storeFile = rootProject.file(props.getProperty("storeFile"))
            storePassword = props.getProperty("storePassword")
            keyAlias = props.getProperty("keyAlias")
            keyPassword = props.getProperty("keyPassword")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            signingConfigs.findByName("release")?.let { signingConfig = it }
            // -PdenemeImzasi: mağaza anahtarı olmadan telefona kurulabilen yayın sürümü (mağazaya yüklenemez)
            if (project.hasProperty("denemeImzasi")) signingConfig = signingConfigs.getByName("debug")
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures { buildConfig = true }
}

// Oyun ekranları tek yerde durur (../public); her derlemede pakete kopyalanır
abstract class CopyScreens : DefaultTask() {
    @get:InputFiles abstract val screens: ConfigurableFileCollection
    @get:Internal abstract val from: DirectoryProperty
    @get:OutputDirectory abstract val output: DirectoryProperty
    @get:Inject abstract val fs: FileSystemOperations

    @TaskAction fun run() {
        fs.sync {
            from(this@CopyScreens.from) {
                include("*.html", "*.js", "*.css", "fonts/**", "icons/icon.svg")
                exclude("sw.js", "style.css", "pitch.js")
            }
            into(output.dir("oyun"))
        }
    }
}
val copyScreens = tasks.register<CopyScreens>("copyScreens") {
    from.set(rootProject.layout.projectDirectory.dir("../public"))
    screens.from(rootProject.fileTree("../public"))
}
androidComponents.onVariants { it.sources.assets?.addGeneratedSourceDirectory(copyScreens, CopyScreens::output) }

dependencies {
    implementation(platform("org.jetbrains.kotlin:kotlin-bom:1.8.22")) // activity eski kotlin parçalarını çağırıyor, sürümler eşitlenir
    implementation("androidx.activity:activity:1.9.2")
    implementation("androidx.core:core-splashscreen:1.0.1")
}
