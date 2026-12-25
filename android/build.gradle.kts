plugins {
    id("com.android.application") version "8.10.1" apply false
}

// OneDrive derleme dosyalarını eşitlerken kilitliyor: çıktı klasörü -PcikisKlasoru ile dışarı alınabilir
val outside = providers.gradleProperty("cikisKlasoru").orNull
if (outside != null) allprojects { layout.buildDirectory.set(File(outside, name.replace(' ', '-'))) }
