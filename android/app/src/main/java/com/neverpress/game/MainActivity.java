package com.neverpress.game;

import com.getcapacitor.BridgeActivity;
import android.os.Bundle;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScoreGalleryPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
