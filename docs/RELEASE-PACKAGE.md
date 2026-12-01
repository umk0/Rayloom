# Переносимая Windows-сборка Rayloom

На 26 ноября 2026 переносимый комплект 0.6.0 проходит приёмку для Windows x64.
Из этой же папки собирается [Windows Setup](INSTALLER-UPDATE.md).

## Сборка

`npm run build:portable` сначала проверяет TypeScript и собирает renderer через
обычный механизм хранения двух версий, затем создаёт пакет в
`release-history/current/`. Там находятся `Rayloom.exe`, Electron, `app/dist`,
ядро OpenRGB, семь нативных плагинов, отдельный Node 24.15.0 и краткоживущий
launcher фонового агента. Пакет содержит GPL, доступные лицензии плагинов,
Electron/Chromium, Node, Mantine, Monaco и шрифта. Для Node закреплены исходник
[v24.15.0 LICENSE](https://github.com/nodejs/node/blob/v24.15.0/LICENSE) и
SHA256 `4573185d56580da2b890ba34a85a409257640f1c5632eade4300137266194d18`.

`release-history/previous/` хранит только предыдущий полный комплект. В пакет
попадают только файлы из проверенного manifest текущего renderer: архивные JS
ресурсы для уже открытого редактора не загрязняют новый выпуск.
Структуру каталогов пакета определяют файлы. Пустые исходные каталоги
пропускаются при упаковке, чтобы структура Setup зависела от manifest.
Повторная сборка с теми же входными файлами не меняет его. Пакет содержит
`release.json` с SHA256 каждого файла; перед ротацией хеши текущей версии
проверяются. При незавершённой транзакции сборка останавливается, оставляя
файлы для восстановления. Каталог `release-history/` исключён из Git.
Одинаковые файлы двух версий могут иметь общие жёсткие ссылки для экономии
места; файлы опубликованного комплекта нельзя изменять на месте.

Профили, сцены, макеты, токены и журналы в пакет не копируются. Поставляемая
версия по умолчанию хранит данные в `%LOCALAPPDATA%\Rayloom`. Локальная
сборка использует `runtime/user-data`. При запуске установленной копии
launcher передаёт выбранный в Setup путь из `profile-path.txt`. Для проверки
переносимой копии можно задать `RAYLOOM_USER_DATA` и `RAYLOOM_MODE=virtual`.
Ротация затрагивает только каталоги версий. Для переноса рабочего профиля
через Setup сначала завершите старый фоновый движок.

## Проверка без управления светом

`npm run test:portable` сверяет пакет с manifest, проверяет оба launcher в
режиме `--check-only`, запускает отдельный агент с виртуальным устройством,
дожидается семи плагинов, применяет цвет и отсоединяет клиента. При повторном
подключении тест сверяет идентификаторы процессов, группу и фактические цвета
виртуальных LED, проверяет рост счётчика кадров и штатно завершает агент.
`npm test` проверяет ротацию,
отсутствие профилей и отказ при повреждённом комплекте.

На 13 ноября текущий комплект содержит 335 файлов плюс manifest; предыдущий
комплект сохранён. Нативный виртуальный прогон из `release-history/current`
обнаружил одно устройство и семь плагинов. Общий unit-прогон: 374 passed,
0 failed, 1 skipped. Новое ядро и агент именуются Rayloom; повышенная задача
локальной сборки перенесена без смены каталога профиля. Физический запуск нового
ядра и проверка входа в Windows ещё не выполнены.

26 ноября в проверяемом комплекте 351 файл плюс manifest. Установка, обновление,
откат и удаление прошли через тот же модуль, который вызывает Setup, с архивным
макетом и сценой во временном каталоге. Приёмка самого Setup на чистой Windows,
интеграция с автозапуском и аппаратные сценарии остаются открыты.
[Остальные критерии выпуска](RELEASE-PLAN.md).

Для проверки происхождения DLL на сборочном ПК запустите `npm run test:native-metadata`.
Qt читает метаданные непосредственно из семи файлов пакета. Скрипт сверяет
версию, API и upstream-коммит с закреплёнными исходниками. Путь к другому
переносимому пакету можно передать после `--`. В проверенной сборке каталог
`app/core/licenses` также содержит оригинальные ведомости SPDX для Qt Base и Qt 5
Compatibility. По ведомостям из закреплённого архива проверены 15 DLL Qt в комплекте.
В том же каталоге находятся тексты лицензий Qt, HIDAPI, libusb, Mbed TLS,
PawnIO.Modules и библиотек, включённых в ядро и плагины. Индекс
`app/core/licenses/NOTICES.md` указывает происхождение бинарников и исходники.
В комплекте от 27 ноября 379 записей в manifest. После упаковки NSIS команда
`npm run test:setup-payload` распаковывает установщик и сверяет его содержимое.

В следующем комплекте 0.6.0 ядро и семь плагинов загружают Visual C++ Runtime
из каталога `app/core/release`. Для упаковки нужны шесть x64 DLL из
`VC/Redist/MSVC/14.44.35112/x64/Microsoft.VC143.CRT` в Visual Studio 2022
Build Tools. Сборщик сверяет их SHA-256 с `windowsCrt` в
`docs/sources.lock.json`. При обновлении этой зависимости нужно обновить
контрольные суммы и повторить `npm run test:portable`. На Windows тест
проверяет полный путь каждой библиотеки в процессе запущенного ядра.
Setup устанавливает эти файлы вместе с приложением.

В сборке Windows x64 три статические библиотеки Mbed TLS 3.6.8 собираются
из официального архива с контрольной суммой из `docs/sources.lock.json`.
`npm run test:portable` сверяет версию статически скомпонованной библиотеки,
которую сообщает запущенное ядро. Текст лицензии лежит в
`app/core/licenses/mbedtls-3.6.8/LICENSE`.

Сборщик помещает [инструкцию по датчикам](HARDWARE-SYNC-WINDOWS.md) рядом с
`Rayloom.exe`. Комплект включает LibreHardwareMonitor, его управляемые
зависимости и адаптер Rayloom. При сборке архив и DLL сверяются с
`docs/sources.lock.json`. Hardware Sync читает показания через отдельный
процесс `Rayloom-Sensors.exe`. Для запуска интеграционной проверки всех семи плагинов на
виртуальном контроллере из собранного комплекта выполните
`npm run test:plugins -- release-history/current`.

## Файлы для GitHub

В тег `vX.Y.Z` приложите четыре файла одной версии. Установщик и его SHA-256
использует служба обновления. Архив содержит соответствующие этому Setup
исходники приложения, ядра, плагинов и инструкции по сборке.

```text
Rayloom-Setup-X.Y.Z.exe
Rayloom-Setup-X.Y.Z.exe.sha256
Rayloom-X.Y.Z-src.zip
Rayloom-X.Y.Z-src.zip.sha256
```

Экспортируйте исходники из каталога, из которого собран Setup. Ниже команды
для запуска из корня проекта после проверки установщика. Каталог экспорта
и ZIP должны быть новыми, чтобы в них попали файлы только этой сборки.

```powershell
$locations = node scripts/release-paths.mjs
if ($LASTEXITCODE -ne 0) { throw 'Cannot resolve release artifact paths' }
$locations = $locations | ConvertFrom-Json
$version = $locations.version
$sourceRoot = $locations.source
$snapshot = Join-Path $sourceRoot "Rayloom-$version-src"
$archive = "$snapshot.zip"
$sevenZip = Join-Path $env:ProgramFiles '7-Zip\7z.exe'
if ((Test-Path -LiteralPath $snapshot) -or (Test-Path -LiteralPath $archive)) {
    throw 'Choose an unused export path'
}
node scripts/export-public-source.mjs $snapshot
if ($LASTEXITCODE -ne 0) { throw 'Source export failed' }

Push-Location -LiteralPath $snapshot
try {
    & $sevenZip a -tzip -mm=Deflate -mx=7 -mmt=1 -mtc=off -mta=off -mtm=off $archive '.\*'
    if ($LASTEXITCODE -ne 0) { throw 'Source archive failed' }
} finally {
    Pop-Location
}
& $sevenZip t $archive
if ($LASTEXITCODE -ne 0) { throw 'Source archive verification failed' }
$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $archive).Hash.ToLowerInvariant()
$name = [IO.Path]::GetFileName($archive)
[IO.File]::WriteAllText("$archive.sha256", "$hash *$name`n")
```

В установленном комплекте лицензии Rayloom и OpenRGB находятся в `app/LICENSE`
и `app/core/LICENSE`. Лицензии нативных плагинов лежат в каталогах
`app/plugins`, а индекс нативных зависимостей — в `app/core/licenses/NOTICES.md`.
Уведомления renderer, Node и Electron находятся в `app/dist/licenses`,
`app/runtime/node/LICENSE` и `electron/LICENSES.chromium.html`.
Сверьте вложенный manifest и SHA-256 Setup перед загрузкой файлов. Публикуйте
стабильный выпуск после проверок из [плана релиза](RELEASE-PLAN.md).
