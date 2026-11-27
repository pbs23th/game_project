package com.neverpress.game;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

@CapacitorPlugin(name = "ScoreGallery", permissions = {
    @Permission(alias = "legacyStorage", strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE })
})
public class ScoreGalleryPlugin extends Plugin {
    @PluginMethod
    public void savePng(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q &&
            getPermissionState("legacyStorage") != PermissionState.GRANTED) {
            requestPermissionForAlias("legacyStorage", call, "storagePermission");
            return;
        }
        writeImage(call);
    }

    @PermissionCallback
    private void storagePermission(PluginCall call) {
        if (getPermissionState("legacyStorage") == PermissionState.GRANTED) writeImage(call);
        else call.reject("Gallery permission denied");
    }

    private void writeImage(PluginCall call) {
        String filename = call.getString("filename");
        String data = call.getString("data");
        if (filename == null || !filename.matches("never-press-score-[0-9]+\\.png") || data == null) {
            call.reject("Invalid score image");
            return;
        }
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) saveMediaStore(filename, bytes);
            else saveLegacy(filename, bytes);
            call.resolve();
        } catch (IOException | IllegalArgumentException | SecurityException exception) {
            call.reject("Unable to save score image", exception);
        }
    }

    private void saveMediaStore(String filename, byte[] bytes) throws IOException {
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Images.Media.DISPLAY_NAME, filename);
        values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
        values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/NEVER PRESS");
        values.put(MediaStore.Images.Media.IS_PENDING, 1);
        Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
        if (uri == null) throw new IOException("Could not create gallery entry");

        boolean saved = false;
        try {
            try (OutputStream stream = resolver.openOutputStream(uri)) {
                if (stream == null) throw new IOException("Could not open gallery entry");
                stream.write(bytes);
            }
            values.clear();
            values.put(MediaStore.Images.Media.IS_PENDING, 0);
            saved = resolver.update(uri, values, null, null) > 0;
            if (!saved) throw new IOException("Could not publish gallery entry");
        } finally {
            if (!saved) resolver.delete(uri, null, null);
        }
    }

    @SuppressWarnings("deprecation")
    private void saveLegacy(String filename, byte[] bytes) throws IOException {
        File album = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "NEVER PRESS");
        if (!album.isDirectory() && !album.mkdirs()) throw new IOException("Could not create album");
        File image = new File(album, filename);
        try (FileOutputStream stream = new FileOutputStream(image)) {
            stream.write(bytes);
        }
        MediaScannerConnection.scanFile(getContext(), new String[] { image.getAbsolutePath() }, new String[] { "image/png" }, null);
    }
}
