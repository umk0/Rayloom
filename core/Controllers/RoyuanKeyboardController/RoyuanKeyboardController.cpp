/*---------------------------------------------------------*\
| RoyuanKeyboardController.cpp                              |
|                                                           |
|   Driver for ROYUAN-based keyboard lighting controllers   |
|                                                           |
|   This file is part of the OpenRGB project                |
|   SPDX-License-Identifier: GPL-2.0-or-later               |
\*---------------------------------------------------------*/

#include "RoyuanKeyboardController.h"
#include "LogManager.h"
#include "StringUtils.h"

#include <algorithm>
#include <chrono>
#include <cstring>
#include <thread>

RoyuanKeyboardProfile RoyuanKeyboardProfile::EpomakerLegacy()
{
    RoyuanKeyboardProfile profile;

    profile.protocol                           = RoyuanKeyboardProtocol::Legacy;
    profile.checksum_type                      = RoyuanChecksumType::NextPowerOfTwo;
    profile.speed_max                          = 0x05;
    profile.speed_default                      = 0x04;
    profile.brightness_max                     = 0x04;
    profile.brightness_default                 = 0x04;
    profile.option_default                     = 0x00;
    profile.dazzle_default                     = 0x07;
    profile.direct_mode_id                     = 0x00;
    profile.reverse_speed                      = false;
    profile.supports_readback                  = false;
    profile.supports_direct_mode               = false;
    profile.force_option_default               = false;
    profile.solid_option_default               = 0x00;
    profile.solid_option_overrides_static      = false;
    profile.fallback_name                      = "ROYUAN Keyboard";

    return(profile);
}

RoyuanKeyboardProfile RoyuanKeyboardProfile::AkkoBSeries()
{
    RoyuanKeyboardProfile profile;

    profile.protocol                           = RoyuanKeyboardProtocol::AkkoBSeries;
    profile.checksum_type                      = RoyuanChecksumType::OnesComplement;
    profile.speed_max                          = ROYUAN_AKKO_SPEED_MAX;
    profile.speed_default                      = ROYUAN_AKKO_SPEED_DEFAULT;
    profile.brightness_max                     = ROYUAN_AKKO_BRIGHTNESS_MAX;
    profile.brightness_default                 = ROYUAN_AKKO_BRIGHTNESS_DEFAULT;
    profile.option_default                     = 0x08;
    profile.dazzle_default                     = 0x00;
    profile.direct_mode_id                     = 0x00;
    profile.reverse_speed                      = true;
    profile.supports_readback                  = true;
    profile.supports_direct_mode               = false;
    profile.force_option_default               = true;
    profile.solid_option_default               = 0x00;
    profile.solid_option_overrides_static      = false;
    profile.fallback_name                      = "Akko 3068B Plus";

    return(profile);
}

RoyuanKeyboardProfile RoyuanKeyboardProfile::GK68HEPro()
{
    RoyuanKeyboardProfile profile;

    profile.protocol                           = RoyuanKeyboardProtocol::AkkoBSeries;
    profile.checksum_type                      = RoyuanChecksumType::OnesComplement;
    profile.speed_max                          = ROYUAN_SKYLOONG_GK68HE_PRO_SPEED_MAX;
    profile.speed_default                      = ROYUAN_SKYLOONG_GK68HE_PRO_SPEED_DEFAULT;
    profile.brightness_max                     = ROYUAN_SKYLOONG_GK68HE_PRO_BRIGHTNESS_MAX;
    profile.brightness_default                 = ROYUAN_SKYLOONG_GK68HE_PRO_BRIGHTNESS_DEFAULT;
    profile.option_default                     = 0x08;
    profile.dazzle_default                     = 0x00;
    profile.direct_mode_id                     = ROYUAN_SKYLOONG_GK68HE_PRO_EFFECT_DIRECT;
    profile.reverse_speed                      = true;
    profile.supports_readback                  = true;
    profile.supports_direct_mode               = true;
    profile.force_option_default               = false;
    profile.solid_option_default               = 0x07;
    profile.solid_option_overrides_static      = true;
    profile.fallback_name                      = "Skyloong GK68HE Pro";

    return(profile);
}

RoyuanKeyboardController::RoyuanKeyboardController(hid_device* dev_handle, char* path, const RoyuanKeyboardProfile& profile, bool wireless_receiver, const std::string& stable_serial)
{
    dev                 = dev_handle;
    location            = path;
    this->profile       = profile;
    is_wireless_receiver = wireless_receiver;
    this->stable_serial = stable_serial;
    valid               = false;

    current_mode        = 0x01;
    current_speed       = profile.speed_default;
    current_brightness  = profile.brightness_default;
    current_dazzle      = profile.dazzle_default;
    current_option      = profile.option_default;
    current_red         = 0x00;
    current_green       = 0x00;
    current_blue        = 0x00;

    wchar_t name_string[ROYUAN_HID_MAX_STR] = { 0 };

    if(hid_get_manufacturer_string(dev, name_string, ROYUAN_HID_MAX_STR) == 0)
    {
        device_name = StringUtils::wstring_to_string(name_string);
    }

    std::memset(name_string, 0, sizeof(name_string));

    if(hid_get_product_string(dev, name_string, ROYUAN_HID_MAX_STR) == 0)
    {
        std::string product_name = StringUtils::wstring_to_string(name_string);

        if(!product_name.empty())
        {
            if(!device_name.empty())
            {
                device_name.append(" ");
            }

            device_name.append(product_name);
        }
    }

    if(device_name.empty())
    {
        device_name = profile.fallback_name;
    }

    valid = !profile.supports_readback || ReadState();
}

RoyuanKeyboardController::~RoyuanKeyboardController()
{
    hid_close(dev);
}

bool RoyuanKeyboardController::IsValid() const
{
    return(valid);
}

std::string RoyuanKeyboardController::GetDeviceName()
{
    return(device_name);
}

std::string RoyuanKeyboardController::GetSerial()
{
    if(!stable_serial.empty())
    {
        return(stable_serial);
    }

    wchar_t serial_string[ROYUAN_HID_MAX_STR] = { 0 };

    if(hid_get_serial_number_string(dev, serial_string, ROYUAN_HID_MAX_STR) != 0)
    {
        return("");
    }

    return(StringUtils::wstring_to_string(serial_string));
}

std::string RoyuanKeyboardController::GetLocation()
{
    return("HID: " + location);
}

RoyuanKeyboardProtocol RoyuanKeyboardController::GetProtocol() const
{
    return(profile.protocol);
}

unsigned char RoyuanKeyboardController::GetMode() const
{
    return(current_mode);
}

unsigned char RoyuanKeyboardController::GetSpeed() const
{
    return(current_speed);
}

unsigned char RoyuanKeyboardController::GetBrightness() const
{
    return(current_brightness);
}

unsigned char RoyuanKeyboardController::GetDirectModeID() const
{
    return(profile.direct_mode_id);
}

unsigned char RoyuanKeyboardController::GetRed() const
{
    return(current_red);
}

unsigned char RoyuanKeyboardController::GetGreen() const
{
    return(current_green);
}

unsigned char RoyuanKeyboardController::GetBlue() const
{
    return(current_blue);
}

unsigned char RoyuanKeyboardController::CalculateChecksum(const unsigned char* data, std::size_t length) const
{
    unsigned int sum = 0;

    for(std::size_t index = 0; index < length; index++)
    {
        sum += data[index];
    }

    if(profile.checksum_type == RoyuanChecksumType::OnesComplement)
    {
        return(static_cast<unsigned char>(0xFF - (sum & 0xFF)));
    }

    unsigned int next_power_of_two = 1;

    while(next_power_of_two < sum)
    {
        next_power_of_two <<= 1;
    }

    return(static_cast<unsigned char>((next_power_of_two - sum - 1) & 0xFF));
}

bool RoyuanKeyboardController::ReadState()
{
    unsigned char request[ROYUAN_REPORT_LENGTH + 1] = { 0x00 };

    request[1] = ROYUAN_COMMAND_GET_LED_PARAMS;
    request[8] = CalculateChecksum(&request[1], 7);

    int result = SendFeatureReport(request, sizeof(request));

    if(result < 0)
    {
        LOG_DEBUG("[ROYUAN]: GET_LEDPARAM request failed: %ls", hid_error(dev));
        return(false);
    }

    for(unsigned int attempt = 0; attempt < 5; attempt++)
    {
        std::this_thread::sleep_for(std::chrono::milliseconds(80));

        unsigned char response[ROYUAN_REPORT_LENGTH + 1] = { 0x00 };
        result = GetFeatureReport(response, sizeof(response));

        if(result > 8 && response[1] == ROYUAN_COMMAND_GET_LED_PARAMS)
        {
            current_mode        = response[2];
            current_speed       = response[3] <= profile.speed_max ? profile.speed_max - response[3] : profile.speed_default;
            current_brightness  = std::min<unsigned char>(response[4], profile.brightness_max);
            current_option      = response[5];
            current_red         = response[6];
            current_green       = response[7];
            current_blue        = response[8];
            return(true);
        }
    }

    LOG_DEBUG("[ROYUAN]: Device did not answer GET_LEDPARAM");
    return(false);
}

bool RoyuanKeyboardController::SendUpdate()
{
    unsigned char buffer[ROYUAN_REPORT_LENGTH + 1] = { 0x00 };

    buffer[1] = ROYUAN_COMMAND_SET_LED_PARAMS;
    buffer[2] = current_mode;

    if(profile.reverse_speed)
    {
        buffer[3] = profile.speed_max - std::min<unsigned char>(current_speed, profile.speed_max);
    }
    else
    {
        buffer[3] = std::min<unsigned char>(current_speed, profile.speed_max);
    }

    buffer[4] = std::min<unsigned char>(current_brightness, profile.brightness_max);

    if(profile.solid_option_overrides_static && current_mode == ROYUAN_AKKO_EFFECT_STATIC)
    {
        buffer[5] = profile.solid_option_default;
    }
    else
    {
        buffer[5] = current_option | current_dazzle;
    }

    buffer[6] = current_red;
    buffer[7] = current_green;
    buffer[8] = current_blue;
    buffer[9] = CalculateChecksum(&buffer[1], 8);

    int result = SendFeatureReport(buffer, sizeof(buffer));

    if(result < 0)
    {
        LOG_ERROR("[ROYUAN]: SET_LEDPARAM failed: %ls", hid_error(dev));
        return(false);
    }

    return(true);
}

void RoyuanKeyboardController::SetDazzle(bool is_dazzle)
{
    if(profile.protocol == RoyuanKeyboardProtocol::Legacy)
    {
        current_dazzle = is_dazzle ? 0x08 : 0x07;
    }
}

void RoyuanKeyboardController::SetOption(unsigned char option)
{
    current_option = option;
}

void RoyuanKeyboardController::SetMode(unsigned char mode, unsigned char speed, unsigned char brightness)
{
    current_mode        = mode;
    current_speed       = std::min<unsigned char>(speed, profile.speed_max);
    current_brightness  = std::min<unsigned char>(brightness, profile.brightness_max);

    if(profile.protocol == RoyuanKeyboardProtocol::AkkoBSeries && profile.force_option_default)
    {
        current_option = (profile.supports_direct_mode && mode == profile.direct_mode_id) ? 0x00 : profile.option_default;
    }

    SendUpdate();

    if(profile.supports_direct_mode && mode == profile.direct_mode_id)
    {
        SendDirectColor();
    }
}

void RoyuanKeyboardController::SetColor(unsigned char red, unsigned char green, unsigned char blue)
{
    current_red     = red;
    current_green   = green;
    current_blue    = blue;

    if(profile.supports_direct_mode && current_mode == profile.direct_mode_id)
    {
        SendDirectColor();
        return;
    }

    if(profile.protocol == RoyuanKeyboardProtocol::AkkoBSeries && profile.force_option_default)
    {
        current_option = profile.option_default;
    }

    SendUpdate();
}

void RoyuanKeyboardController::SetSideLight(unsigned char mode, unsigned char speed, unsigned char brightness, unsigned char option, unsigned char red, unsigned char green, unsigned char blue)
{
    /* The HE108 firmware exposes its two side strips as one independently
     * configurable lighting unit.  Its packet layout mirrors SET_LEDPARAM,
     * but uses command 0x08 (SET_SLEDPARAM). */
    unsigned char buffer[ROYUAN_REPORT_LENGTH + 1] = { 0x00 };

    buffer[1] = 0x08;
    buffer[2] = mode;
    buffer[3] = std::min<unsigned char>(speed, profile.speed_max);
    buffer[4] = std::min<unsigned char>(brightness, profile.brightness_max);
    buffer[5] = option;
    buffer[6] = red;
    buffer[7] = green;
    buffer[8] = blue;
    buffer[9] = CalculateChecksum(&buffer[1], 8);

    if(SendFeatureReport(buffer, sizeof(buffer)) < 0)
    {
        LOG_ERROR("[ROYUAN]: SET_SLEDPARAM failed: %ls", hid_error(dev));
    }
}

bool RoyuanKeyboardController::SendDirectColor()
{
    unsigned char buffer[ROYUAN_REPORT_LENGTH + 1] = { 0x00 };

    buffer[1] = ROYUAN_COMMAND_SET_DIRECT_COLOR;
    buffer[2] = current_red;
    buffer[3] = current_green;
    buffer[4] = current_blue;
    buffer[8] = CalculateChecksum(&buffer[1], 7);

    int result = SendFeatureReport(buffer, sizeof(buffer));

    if(result < 0)
    {
        LOG_ERROR("[ROYUAN]: SET_DIRECT_COLOR failed: %ls", hid_error(dev));
        return(false);
    }

    return(true);
}

bool RoyuanKeyboardController::SetUserPic(const unsigned char* slot_colors, unsigned char layer)
{
    static const unsigned int frame_sizes[ROYUAN_SKYLOONG_GK68HE_PRO_USERPIC_FRAMES] =
    {
        56, 56, 56, 56, 56, 56, 42
    };

    static const unsigned char frame_length_lo[ROYUAN_SKYLOONG_GK68HE_PRO_USERPIC_FRAMES] =
    {
        56, 56, 56, 56, 56, 56, 42
    };

    static const unsigned char frame_length_hi[ROYUAN_SKYLOONG_GK68HE_PRO_USERPIC_FRAMES] =
    {
        0, 0, 0, 0, 0, 0, 1
    };

    unsigned int offset = 0;

    for(unsigned int frame = 0; frame < ROYUAN_SKYLOONG_GK68HE_PRO_USERPIC_FRAMES; frame++)
    {
        unsigned char buffer[ROYUAN_REPORT_LENGTH + 1] = { 0x00 };

        buffer[1] = ROYUAN_COMMAND_SET_USERPIC;
        buffer[2] = layer;
        buffer[3] = 0xFF;
        buffer[4] = frame;
        buffer[5] = frame_length_lo[frame];
        buffer[6] = frame_length_hi[frame];
        buffer[7] = 0x00;

        std::memcpy(&buffer[9], &slot_colors[offset], frame_sizes[frame]);
        offset += frame_sizes[frame];

        buffer[8] = CalculateChecksum(&buffer[1], 7);

        int result = SendFeatureReport(buffer, sizeof(buffer));

        if(result < 0)
        {
            LOG_ERROR("[ROYUAN]: SET_USERPIC failed: %ls", hid_error(dev));
            return(false);
        }
    }

    return(true);
}

bool RoyuanKeyboardController::StartUserGif()
{
    /*
     * EPOMAKER Driver v4 enters its on-device animation writer with a small
     * SET_USERGIF command before it streams the seven payload pages per
     * frame.  This is deliberately separate from SET_USERPIC: the latter
     * commits a static layer to flash and is therefore not a frame transport.
     */
    unsigned char buffer[ROYUAN_REPORT_LENGTH + 1] = { 0x00 };

    buffer[1] = ROYUAN_COMMAND_SET_USERGIF;
    buffer[4] = 0x00;
    buffer[8] = CalculateChecksum(&buffer[1], 7);

    if(SendFeatureReport(buffer, sizeof(buffer)) < 0)
    {
        LOG_ERROR("[ROYUAN]: SET_USERGIF start failed: %ls", hid_error(dev));
        return(false);
    }

    /* Matches the vendor driver's post-start settle window. */
    std::this_thread::sleep_for(std::chrono::milliseconds(300));
    return(true);
}

bool RoyuanKeyboardController::SetUserGifFrame(const unsigned char* slot_colors, unsigned char frame, unsigned char frame_count, unsigned short delay_ticks)
{
    static const unsigned int frame_sizes[ROYUAN_SKYLOONG_GK68HE_PRO_USERPIC_FRAMES] =
    {
        56, 56, 56, 56, 56, 56, 42
    };

    unsigned int offset = 0;

    for(unsigned int packet = 0; packet < ROYUAN_SKYLOONG_GK68HE_PRO_USERPIC_FRAMES; packet++)
    {
        unsigned char buffer[ROYUAN_REPORT_LENGTH + 1] = { 0x00 };

        buffer[1] = ROYUAN_COMMAND_SET_USERGIF;
        buffer[2] = frame;
        buffer[3] = static_cast<unsigned char>(packet);
        buffer[4] = 0x01;
        buffer[5] = frame_count;
        buffer[6] = static_cast<unsigned char>(delay_ticks & 0xFF);
        buffer[7] = static_cast<unsigned char>((delay_ticks >> 8) & 0xFF);
        buffer[8] = CalculateChecksum(&buffer[1], 7);

        std::memcpy(&buffer[9], &slot_colors[offset], frame_sizes[packet]);
        offset += frame_sizes[packet];

        if(SendFeatureReport(buffer, sizeof(buffer)) < 0)
        {
            LOG_ERROR("[ROYUAN]: SET_USERGIF frame failed: %ls", hid_error(dev));
            return(false);
        }

        /* The stock driver leaves this inter-page guard in place as well. */
        std::this_thread::sleep_for(std::chrono::milliseconds(5));
    }

    return(true);
}

int RoyuanKeyboardController::SendFeatureReport(const unsigned char* buffer, std::size_t length)
{
    if(is_wireless_receiver && !PrepareWirelessSend())
    {
        LOG_DEBUG("[ROYUAN]: 2.4G receiver is not ready to send a keyboard command");
        return(-1);
    }

    return(hid_send_feature_report(dev, buffer, length));
}

int RoyuanKeyboardController::GetFeatureReport(unsigned char* buffer, std::size_t length)
{
    if(is_wireless_receiver && !PrepareWirelessRead())
    {
        LOG_DEBUG("[ROYUAN]: 2.4G receiver has no keyboard response ready");
        return(-1);
    }

    return(hid_get_feature_report(dev, buffer, length));
}

bool RoyuanKeyboardController::QueryWirelessStatus(unsigned char* status, std::size_t length)
{
    unsigned char request[ROYUAN_REPORT_LENGTH + 1] = { 0x00 };
    request[1] = 0xF7;

    if(hid_send_feature_report(dev, request, sizeof(request)) < 0)
    {
        return(false);
    }

    std::this_thread::sleep_for(std::chrono::milliseconds(10));
    std::memset(status, 0, length);
    return(hid_get_feature_report(dev, status, length) >= 10);
}

bool RoyuanKeyboardController::PrepareWirelessSend()
{
    unsigned char status[ROYUAN_REPORT_LENGTH + 1] = { 0x00 };

    for(unsigned int attempt = 0; attempt < 5; attempt++)
    {
        std::this_thread::sleep_for(std::chrono::milliseconds(100));

        if(!QueryWirelessStatus(status, sizeof(status)))
        {
            continue;
        }

        /* HIDAPI leaves the report id at byte zero.  The receiver status
         * begins at byte one: 6=keyboard/both, 3=online (zero), 5=send. */
        const unsigned char* payload = &status[1];
        const bool keyboard_present = payload[6] == 0x01 || payload[6] == 0x03;

        if(keyboard_present && payload[3] == 0x00 && payload[5] == 0x01)
        {
            unsigned char select_keyboard[ROYUAN_REPORT_LENGTH + 1] = { 0x00 };
            select_keyboard[1] = 0xF6;
            select_keyboard[2] = 0x0A;
            std::this_thread::sleep_for(std::chrono::milliseconds(10));
            return(hid_send_feature_report(dev, select_keyboard, sizeof(select_keyboard)) >= 0);
        }
    }

    return(false);
}

bool RoyuanKeyboardController::PrepareWirelessRead()
{
    unsigned char status[ROYUAN_REPORT_LENGTH + 1] = { 0x00 };

    for(unsigned int attempt = 0; attempt < 5; attempt++)
    {
        std::this_thread::sleep_for(std::chrono::milliseconds(80));

        if(!QueryWirelessStatus(status, sizeof(status)))
        {
            continue;
        }

        const unsigned char* payload = &status[1];
        const bool keyboard_present = payload[6] == 0x01 || payload[6] == 0x03;

        if(keyboard_present && payload[0] == 0x01)
        {
            unsigned char read_keyboard[ROYUAN_REPORT_LENGTH + 1] = { 0x00 };
            read_keyboard[1] = 0xFC;
            std::this_thread::sleep_for(std::chrono::milliseconds(10));
            return(hid_send_feature_report(dev, read_keyboard, sizeof(read_keyboard)) >= 0);
        }
    }

    return(false);
}
