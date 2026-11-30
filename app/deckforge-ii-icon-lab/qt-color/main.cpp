#include <QApplication>
#include <QColorDialog>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QPalette>
#include <QTimer>
#include <QTranslator>
#include <QStringList>
#include <cstdio>
#define WIN32_LEAN_AND_MEAN
#include <windows.h>

int main(int argc, char **argv)
{
    QApplication app(argc, argv);
    const QStringList args = app.arguments();
    if (args.size() != 4 && args.size() != 5) return 2;
    const QColor initial(args.at(1));
    bool handleOk = false;
    const auto handle = args.at(2).toULongLong(&handleOk, 16);
    if (!initial.isValid() || !handleOk) return 2;

    QTranslator translation;
    if (translation.load(QStringLiteral("qtbase_ko"), app.applicationDirPath() + QStringLiteral("/translations")))
        app.installTranslator(&translation);
    app.setStyle(QStringLiteral("Fusion"));
    QPalette palette;
    palette.setColor(QPalette::Window, QColor("#292929"));
    palette.setColor(QPalette::WindowText, QColor("#eeeeee"));
    palette.setColor(QPalette::Base, QColor("#202020"));
    palette.setColor(QPalette::AlternateBase, QColor("#303030"));
    palette.setColor(QPalette::Text, QColor("#eeeeee"));
    palette.setColor(QPalette::Button, QColor("#353535"));
    palette.setColor(QPalette::ButtonText, QColor("#eeeeee"));
    palette.setColor(QPalette::Highlight, QColor("#3279bf"));
    palette.setColor(QPalette::HighlightedText, Qt::white);
    palette.setColor(QPalette::ToolTipBase, QColor("#353535"));
    palette.setColor(QPalette::ToolTipText, Qt::white);
    app.setPalette(palette);

    const QStringList custom = args.at(3).split(',', Qt::SkipEmptyParts);
    for (int i = 0; i < QColorDialog::customCount() && i < custom.size(); ++i) {
        const QColor color(custom.at(i));
        if (color.isValid()) QColorDialog::setCustomColor(i, color);
    }

    // This is Qt's real standard color dialog, including the screen eyedropper.
    QColorDialog dialog(initial);
    dialog.setOption(QColorDialog::DontUseNativeDialog, true);
    dialog.setWindowTitle(QStringLiteral("색 선택 - DeckForge II"));
    dialog.setWindowFlag(Qt::WindowContextHelpButtonHint, false);

    const HWND owner = reinterpret_cast<HWND>(static_cast<quintptr>(handle));
    const HWND hwnd = reinterpret_cast<HWND>(dialog.winId());
    if (owner && IsWindow(owner)) {
        SetWindowLongPtrW(hwnd, GWLP_HWNDPARENT, reinterpret_cast<LONG_PTR>(owner));
        QTimer::singleShot(0, &dialog, [owner, hwnd] {
            RECT parent{}, child{};
            if (GetWindowRect(owner, &parent) && GetWindowRect(hwnd, &child)) {
                SetWindowPos(hwnd, HWND_TOP,
                    parent.left + ((parent.right-parent.left)-(child.right-child.left))/2,
                    parent.top + ((parent.bottom-parent.top)-(child.bottom-child.top))/2,
                    0, 0, SWP_NOSIZE);
            }
            SetForegroundWindow(hwnd);
        });
    }
    // CI uses the same actual dialog; no synthetic renderer-side color result.
    if (args.size() == 5) {
        const QString choice = args.at(4);
        if (choice != QStringLiteral("cancel") && !QColor(choice).isValid()) return 2;
        QTimer::singleShot(50, &dialog, [&dialog, choice] {
            if (choice == QStringLiteral("cancel")) dialog.reject();
            else { dialog.setCurrentColor(QColor(choice)); dialog.accept(); }
        });
    }
    QJsonObject result;
    if (dialog.exec() == QDialog::Accepted)
        result.insert(QStringLiteral("color"), dialog.selectedColor().name(QColor::HexRgb));
    else
        result.insert(QStringLiteral("color"), QJsonValue(QJsonValue::Null));
    QJsonArray saved;
    for (int i = 0; i < QColorDialog::customCount(); ++i)
        saved.append(QColorDialog::customColor(i).name(QColor::HexRgb));
    result.insert(QStringLiteral("custom"), saved);
    const QByteArray json = QJsonDocument(result).toJson(QJsonDocument::Compact);
    std::fwrite(json.constData(), 1, size_t(json.size()), stdout);
    std::fflush(stdout);
    return 0;
}
