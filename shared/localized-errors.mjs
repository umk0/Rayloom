import {messageKeys} from './locale.mjs';
import {cleanPanelError} from './panel-session.mjs';

const keys=new Set(messageKeys);
const existingMessages=new Map([
 ["Запрос Windows отменён.","error.permissionCancelled"],
 ["Не удалось скачать библиотеку OpenRGB.","error.providerDownload"],
 ["Фоновый движок не запущен","error.engineNotRunning"],
 ["Не удалось запустить Rayloom с доступом к RGB-памяти. Проверьте задачу входа Windows.","error.engineAccess"],
 ["Отключите прежний повышенный автозапуск в настройках Rayloom перед заменой этой установки.","error.windowsProtectedReplacement"],
 ["Windows Local AppData was not found.","error.noWindowsAppData"],
 ["The Setup version does not match the selected update.","error.installerVersion"],
 ["Installation paths cannot contain line breaks.","error.installerPaths"],
 ["Windows startup check did not confirm replacement.","error.installerCheck"],
 ["Код изменился во время загрузки. Ваши правки сохранены; повторите открытие, если хотите заменить их.","canvas.changedWhileReading"],
 ["Не удалось прочитать HTML-код.","canvas.invalidCode"],
 ["Код длиннее 200 000 символов. Он не обрезан; сократите его перед запуском или сохранением в библиотеку.","canvas.codeTooLarge"],
 ["Этот файл не содержит корректный градиент. Текущие цвета сохранены.","map.invalidGradient"],
 ["Мой градиент","map.defaultGradient"],
 ["Новые правки градиента сохранены. Чтобы заменить их файлом, выберите его ещё раз.","map.keepNewGradient"],
 ["Список карт изменился вне редактора. Загрузите актуальный список, прежде чем применять карту.","map.staleStructure"],
 ["Сначала сохраните или отмените правки карт.","map.unapplied"],
 ["Сначала сохраните правки выбранной карты.","map.unappliedSelected"],
 ["Карта изменилась вне редактора. Сначала выберите, какие правки оставить.","map.resolveFirst"],
 ["Введите название карты.","map.nameRequired"],
 ["Движок не подтвердил состояние карт. Правки сохранены в редакторе.","map.noState"],
 ["Движок не подтвердил сохранение выбранной карты. Черновик сохранён в редакторе.","map.saveUnconfirmed"],
 ["Список карт изменился. Черновики оставлены в редакторе.","map.changedDrafts"],
 ["Версия карты сохранена. Более новые правки ещё не сохранены.","map.saveRace"],
 ["Карта сохранена.","map.savedNotice"],
 ["Градиент сохранён.","map.gradientSaved"],
 ["Фон отправлен на карту.","map.backgroundApplied"],
 ['LibreHardwareMonitor provider is unavailable','error.sensorUnavailable'],
 ['Release package manifest mismatch','error.packageMismatch'],
 ['Invalid release manifest','error.packageMismatch'],
 ['Selected data directory is not an existing Rayloom profile','error.profileMissing'],
 ['Selected data directory is not empty','error.profileNotEmpty'],
 ['Фоновый движок недоступен','error.backgroundUnavailable'],
 ['Background engine is unavailable','error.backgroundUnavailable'],
]);

/** Localize app errors after transport, preserving unrecognized diagnostic text. */
export function localizeError(value,t){
 const detail=cleanPanelError(value);
 const key=existingMessages.get(detail)??detail;
 return keys.has(key)?t(key):detail;
}
