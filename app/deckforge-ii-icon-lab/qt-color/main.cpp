#include <QApplication>
#include <QColorDialog>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QPalette>
#include <QScreen>
#include <QCursor>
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

    // Independent top-level window; avoid cross-process modality.
    dialog.setWindowFlag(Qt::WindowStaysOnTopHint, true);
    dialog.adjustSize();
    QScreen *screen = QGuiApplication::screenAt(QCursor::pos());
    if (!screen) screen = QGuiApplication::primaryScreen();
    const QRect available = screen ? screen->availableGeometry() : QRect();
    if (available.isValid())
        dialog.move(qMax(available.left(), available.center().x()-dialog.width()/2),
                    qMax(available.top(), available.center().y()-dialog.height()/2));
    // The GUI child must not inherit a hidden startup show state. Explicitly
    // show the native window after Qt creates it and before checking visibility.
    dialog.showNormal();
    QTimer::singleShot(0, &dialog, [&dialog] {
        const HWND hwnd = reinterpret_cast<HWND>(dialog.winId());
        ShowWindow(hwnd, SW_SHOWNORMAL);
        SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
        dialog.raise(); dialog.activateWindow();
        SetForegroundWindow(hwnd);
    });
    bool visibilityOk = true;
    // CI uses the same actual dialog; no synthetic renderer-side color result.
    if (args.size() == 5) {
        const QString choice = args.at(4);
        if (choice != QStringLiteral("cancel") && !QColor(choice).isValid()) return 2;
        auto *verify = new QTimer(&dialog);
        verify->setInterval(100);
        QObject::connect(verify, &QTimer::timeout, &dialog,
            [&dialog, choice, &visibilityOk, available, verify, tries=0]() mutable {
            const HWND hwnd = reinterpret_cast<HWND>(dialog.winId());
            const bool qtVisible = dialog.isVisible(), nativeVisible = IsWindowVisible(hwnd) != FALSE;
            const bool minimized = IsIconic(hwnd) != FALSE;
            const bool onScreen = !available.isValid() || available.intersects(dialog.frameGeometry());
            visibilityOk = qtVisible && nativeVisible && !minimized && onScreen;
            if (!visibilityOk && ++tries < 20) return;
            verify->stop();
            if (!visibilityOk) {
                const QRect g = dialog.frameGeometry();
                std::fprintf(stderr, "Qt visibility: qt=%d native=%d minimized=%d onScreen=%d frame=%d,%d,%d,%d\n",
                    int(qtVisible), int(nativeVisible), int(minimized), int(onScreen), g.x(),g.y(),g.width(),g.height());
                dialog.reject(); return;
            }
            if (choice == QStringLiteral("cancel")) dialog.reject();
            else { dialog.setCurrentColor(QColor(choice)); dialog.accept(); }
        });
        verify->start();
    }
    // A single top-level non-modal event loop; do not re-show via dialog.exec().
    QObject::connect(&dialog, &QDialog::finished, &app, &QCoreApplication::quit);
    app.exec();
    QJsonObject result;
    if (dialog.result() == QDialog::Accepted)
        result.insert(QStringLiteral("color"), dialog.selectedColor().name(QColor::HexRgb));
    else
        result.insert(QStringLiteral("color"), QJsonValue(QJsonValue::Null));
    if (!visibilityOk) return 3;
    QJsonArray saved;
    for (int i = 0; i < QColorDialog::customCount(); ++i)
        saved.append(QColorDialog::customColor(i).name(QColor::HexRgb));
    result.insert(QStringLiteral("custom"), saved);
    const QByteArray json = QJsonDocument(result).toJson(QJsonDocument::Compact);
    std::fwrite(json.constData(), 1, size_t(json.size()), stdout);
    std::fflush(stdout);
    return 0;
}
