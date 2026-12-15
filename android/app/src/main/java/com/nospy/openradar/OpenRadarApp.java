package com.nospy.openradar;

import android.app.Application;

import mobilecore.Core;
import mobilecore.Mobilecore;

/**
 * Holds the single Go core instance shared by MainActivity and TunService.
 * Created lazily so both the UI and the VPN service thread can reach it.
 */
public class OpenRadarApp extends Application {

    public Core core;

    public synchronized Core core() throws Exception {
        if (core == null) {
            core = Mobilecore.newCore(getFilesDir().getAbsolutePath());
        }
        return core;
    }
}
