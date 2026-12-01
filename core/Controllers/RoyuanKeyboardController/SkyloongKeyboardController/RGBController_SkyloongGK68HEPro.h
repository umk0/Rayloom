/*---------------------------------------------------------*\
| RGBController_SkyloongGK68HEPro.h                         |
|                                                           |
|   RGBController for Skyloong GK68HE Pro keyboard          |
|                                                           |
|   Titan                                       05 Aug 2026 |
|                                                           |
|   This file is part of the OpenRGB project                |
|   SPDX-License-Identifier: GPL-2.0-or-later               |
\*---------------------------------------------------------*/

#pragma once

#include <vector>
#include "RGBController.h"
#include "RoyuanKeyboardController.h"

#define GK68HE_PRO_LED_COUNT                67

struct RoyuanKeyboardLayout
{
    const char*         name;
    const char*         vendor;
    const char*         description;
    unsigned int        led_count;
    unsigned int        matrix_rows;
    unsigned int        matrix_columns;
    unsigned int*       matrix_map;
    const unsigned char* led_slots;
    const char* const*  led_names;
};

const RoyuanKeyboardLayout& GetRoyuanKeyboardLayout_SkyloongGK68HEPro();
const RoyuanKeyboardLayout& GetRoyuanKeyboardLayout_EpomakerHE108();

class RGBController_SkyloongGK68HEPro : public RGBController
{
public:
    RGBController_SkyloongGK68HEPro(RoyuanKeyboardController* controller_ptr);
    RGBController_SkyloongGK68HEPro(RoyuanKeyboardController* controller_ptr, const RoyuanKeyboardLayout& layout);
    ~RGBController_SkyloongGK68HEPro();

    void        SetupZones();

    void        DeviceUpdateLEDs();
    void        UpdateZoneLEDs(int zone);
    void        UpdateSingleLED(int led);

    void        DeviceUpdateMode();

    /* Capabilities must be verified per board, not inferred from the common
     * vendor driver. HE108's lightLayout does not advertise LightUserColor. */
    bool        SupportsPerKeyStreaming() const;
    bool        SupportsDeviceAnimation() const;
    unsigned int GetDeviceAnimationLEDCount() const;
    bool        UploadDeviceAnimation(const std::vector<std::vector<RGBColor>>& frames, const std::vector<unsigned short>& delay_ticks);

private:
    RoyuanKeyboardController* controller;
    const RoyuanKeyboardLayout& keyboard_layout;

    void SendCustomLayer();
    bool LayerColorsChanged();
    void UpdateSideLight();

    std::vector<unsigned char> flashed_colors;
    bool          layer_flashed = false;
    RGBColor      flashed_side_color = 0;
    bool          side_light_flashed = false;

    std::vector<unsigned char> mode_options;
};
