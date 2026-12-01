// SPDX-License-Identifier: GPL-2.0-or-later
#pragma once

#include <QJsonArray>
#include <QJsonObject>
#include <QThread>
#include <atomic>

class QLocalSocket;
class QProcess;

class WindowsSensorProvider
{
public:
    WindowsSensorProvider();
    ~WindowsSensorProvider();
    QJsonArray sensors();
    double value(const QString& identifier);

private:
    QJsonObject request(const QByteArray& command, int timeout);
    QThread worker;
    QProcess* process;
    QLocalSocket* socket = nullptr;
    std::atomic_bool readFailed{false};
};
