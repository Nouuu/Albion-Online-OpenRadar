# Native zdtun tunnel: vendored zdtun (LGPLv3, see zdtun/COPYING) + JNI glue.
# Built with ndk-build (no CMake download needed); see build.gradle
# externalNativeBuild.ndkBuild.
LOCAL_PATH := $(call my-dir)

include $(CLEAR_VARS)

LOCAL_MODULE := openradar_tun
# NOTE: zdtun/socks5.c is #included at the end of zdtun.c upstream, so it
# must NOT be listed here (it needs zdtun.c's internal struct definitions).
LOCAL_SRC_FILES := \
    openradar_tun_jni.c \
    zdtun/zdtun.c \
    zdtun/utils.c

# _LITTLE_ENDIAN: all shipped ABIs (arm64-v8a, armeabi-v7a, x86_64) are
# little-endian; zdtun's net_headers.h keys its bitfield layout off it.
# ANDROID: selects zdtun's __android_log_print logging (as upstream CMake).
LOCAL_CFLAGS := -O2 -DANDROID=1 -D_LITTLE_ENDIAN=1 -I$(LOCAL_PATH)/zdtun

LOCAL_LDLIBS := -llog

include $(BUILD_SHARED_LIBRARY)
