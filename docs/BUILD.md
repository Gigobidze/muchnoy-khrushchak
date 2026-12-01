# Сборка

Команды выполняются из корня репозитория на Windows.

## Windows 1.3

`desktop/build.ps1` ищет `csc.exe` в каталогах .NET Framework 4.x и компилирует C# вместе со встроенными ресурсами интерфейса и каталога.

```powershell
.\desktop\build.ps1
```

По умолчанию результат — `desktop/dist/Мучной Хрущак.exe`. Можно передать `-Destination 'D:\build\khrushchak-windows'`. Первый запуск создаёт личные данные рядом с EXE. Для тестов доступны `--headless`, `--data-dir=...`, `--port=...`, `--self-test`.

## Android 1.2

Требования:

- PowerShell 7 на Windows.
- JDK с `javac.exe`, `java.exe` и `keytool.exe`.
- Android SDK Platform 35: файл `platforms/android-35/android.jar`.
- Android SDK Build Tools 35.0.0: AAPT2, D8, zipalign и apksigner.
- Собственный ключ PKCS12 и отдельный текстовый файл с паролем.

Скрипт использует `JAVA_HOME`, затем `javac.exe` из PATH. Для SDK используются `ANDROID_SDK_ROOT` или `ANDROID_HOME`. Можно явно передать пути:

```powershell
.\android\build.ps1 `
  -Jdk 'D:\tools\jdk' `
  -AndroidJar 'D:\Android\Sdk\platforms\android-35\android.jar' `
  -BuildTools 'D:\Android\Sdk\build-tools\35.0.0' `
  -SigningKey 'D:\private\khrushchak-release.p12' `
  -SigningPasswordFile 'D:\private\signing-password.txt' `
  -SigningKeyAlias 'khrushchak-mobile' `
  -Destination 'D:\build\khrushchak-android'
```

Результат — подписанный `Мучной Хрущак Android 1.2.apk`. Скрипт проверяет подпись и выравнивание APK. Пароль читается из файла и временно передаётся инструменту подписи через переменную окружения; прежнее значение переменной восстанавливается после сборки.

### Собственный ключ для новой установки

Создай каталог вне репозитория и выполни команду в интерактивном терминале. `keytool` сам запросит пароль и сведения сертификата:

```powershell
keytool -genkeypair `
  -alias khrushchak-mobile `
  -keyalg RSA -keysize 3072 -validity 10000 `
  -storetype PKCS12 `
  -keystore 'D:\private\khrushchak-release.p12'
```

Сохрани этот пароль в отдельный UTF-8-файл вне репозитория, ограничив доступ к нему. Не публикуй файл пароля и хранилище ключа. Для PKCS12 здесь используются одинаковые пароли хранилища и ключа.

При выпуске обновления сохраняй прежнюю подпись и увеличивай `android:versionCode` в `AndroidManifest.xml`. Ключ ранее выпущенного APK не входит в исходники. Если у тебя уже есть прежний ключ, укажи его вместо создания нового.

## Проверка интеграций

Интерфейс и JavaScript-тесты не проверяют нативные диалоги Android. На телефоне или эмуляторе отдельно проверь установку поверх прежнего APK, миграцию SQLite, Android Keystore, импорт/экспорт через системный выбор файлов, получение ссылок через «Поделиться» и возврат назад.

AI-поиск требует ключа, доступа к выбранной модели и оплачиваемого API. Встроенные тесты не делают платных запросов.

Проверка API новостей после сборки: `python desktop/tests/test_news.py "desktop/dist/Мучной Хрущак.exe"`. Для чтения живого ITMO.Events добавь `--live`; остальная проверка использует тестовые адреса и не вызывает платный API.
