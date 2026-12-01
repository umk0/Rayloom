// SPDX-License-Identifier: GPL-2.0-or-later
#include "WindowsSensorProvider.h"
#include <QCoreApplication>
#include <QElapsedTimer>
#include <QJsonArray>
#include <QJsonDocument>
#include <QLocalServer>
#include <QLocalSocket>
#include <QProcess>
#include <QUuid>
#include <qt_windows.h>
#include <stdexcept>
#include "LogManager.h"
#include "OpenRGBHardwareSyncPlugin.h"

WindowsSensorProvider::WindowsSensorProvider() : process(new QProcess)
{
    process->moveToThread(&worker);
    QObject::connect(&worker, &QThread::finished, process, &QObject::deleteLater);
    worker.start();
}

WindowsSensorProvider::~WindowsSensorProvider()
{
    QMetaObject::invokeMethod(process, [this] {
        if (socket) socket->abort();
        if (process->state() == QProcess::NotRunning) return;
        if (!process->waitForFinished(500))
        {
            process->kill();
            process->waitForFinished(1000);
        }
    }, Qt::BlockingQueuedConnection);
    worker.quit();
    worker.wait();
}

QJsonObject WindowsSensorProvider::request(const QByteArray& command, int timeout)
{
    QByteArray response;
    QString failure;
    QMetaObject::invokeMethod(process, [&] {
        if (command == "list" && process->state() == QProcess::NotRunning)
        {
            QLocalServer listener;
            listener.setSocketOptions(QLocalServer::UserAccessOption);
            const QString channel = "rayloom-sensors-" + QUuid::createUuid().toString(QUuid::WithoutBraces);
            if (!listener.listen(channel))
            {
                failure = listener.errorString();
                return;
            }
            process->setStandardOutputFile(QProcess::nullDevice());
            process->setStandardErrorFile(QProcess::nullDevice());
            process->setCreateProcessArgumentsModifier([](QProcess::CreateProcessArguments* args) {
                args->flags |= CREATE_NO_WINDOW;
            });
            process->start(QCoreApplication::applicationDirPath() + "/Rayloom-Sensors.exe", {channel});
            if (!process->waitForStarted(3000) || !listener.waitForNewConnection(3000))
            {
                failure = "Could not connect to Rayloom-Sensors.exe.";
                process->kill();
                process->waitForFinished(1000);
                return;
            }
            delete socket;
            socket = listener.nextPendingConnection();
            socket->setParent(process);
            ULONG pid = 0;
            const auto pipe = reinterpret_cast<HANDLE>(socket->socketDescriptor());
            if (!GetNamedPipeClientProcessId(pipe, &pid) || pid != process->processId())
            {
                failure = "Unexpected client connected to the sensor pipe.";
                socket->abort();
                process->kill();
                process->waitForFinished(1000);
                return;
            }
        }
        const auto line = command + '\n';
        if (!socket || socket->state() != QLocalSocket::ConnectedState || socket->write(line) != line.size())
        {
            failure = "The sensor process is unavailable.";
            return;
        }

        constexpr qint64 maxResponse = 1024 * 1024;
        QElapsedTimer timer;
        timer.start();
        while (socket->bytesToWrite() > 0)
        {
            const auto remaining = timeout - timer.elapsed();
            if (remaining <= 0 || !socket->waitForBytesWritten(static_cast<int>(remaining))) break;
        }
        while (!socket->canReadLine() && socket->bytesAvailable() < maxResponse)
        {
            const auto remaining = timeout - timer.elapsed();
            if (remaining <= 0 || !socket->waitForReadyRead(static_cast<int>(remaining))) break;
        }
        if (socket->canReadLine() && socket->bytesAvailable() <= maxResponse)
        {
            response = socket->readLine();
            return;
        }
        failure = "The sensor process stopped or failed to respond within the time limit.";
        socket->abort();
        process->kill();
        process->waitForFinished(1000);
    }, Qt::BlockingQueuedConnection);
    if (!failure.isEmpty()) throw std::runtime_error(failure.toStdString());
    const auto document = QJsonDocument::fromJson(response);
    if (!document.isObject()) throw std::runtime_error("Invalid response from the sensor process.");
    const auto object = document.object();
    if (object.contains("error")) throw std::runtime_error(object.value("error").toString().toStdString());
    return object;
}

QJsonArray WindowsSensorProvider::sensors()
{
    const auto inventory = request("list", 10000).value("sensors");
    if (!inventory.isArray()) throw std::runtime_error("Invalid sensor list.");
    return inventory.toArray();
}

double WindowsSensorProvider::value(const QString& identifier)
{
    if (identifier.contains('\n') || identifier.contains('\r')) return 0;
    try
    {
        const auto reading = request("read " + identifier.toUtf8(), 1500).value("value");
        readFailed = false;
        return reading.toDouble();
    }
    catch(const std::exception& error)
    {
        if (!readFailed.exchange(true))
        {
            LOG_WARNING("[OpenRGBHardwareSyncPlugin] Unable to read Windows sensors: %s", error.what());
        }
        return 0;
    }
}
