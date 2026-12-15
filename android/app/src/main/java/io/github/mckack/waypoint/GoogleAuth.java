package io.github.mckack.waypoint;

import android.app.Activity;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;
import java.util.ArrayList;
import java.util.List;

/**
 * Google access tokens for Drive (app data), the Waypoint calendar and tasks, from the Google account on the phone.
 * Google's web sign-in is blocked inside apps, so this uses Android's Authorization API instead.
 * Needs an "Android" OAuth client in the same Google Cloud project as the web client, with this app's
 * package name (io.github.mckack.waypoint) and the SHA-1 of the key the APK is signed with.
 */
@CapacitorPlugin(name = "GoogleAuth")
public class GoogleAuth extends Plugin {
    private ActivityResultLauncher<IntentSenderRequest> launcher;
    private PluginCall pending;

    @Override
    public void load() {
        launcher = getActivity().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), res -> {
            PluginCall call = pending; pending = null;
            if (call == null) return;
            if (res.getResultCode() != Activity.RESULT_OK || res.getData() == null) { call.reject("Sign-in cancelled"); return; }
            try { call.resolve(toJs(Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(res.getData()))); }
            catch (Exception e) { call.reject(e.getMessage() != null ? e.getMessage() : "Sign-in failed"); }
        });
    }

    @PluginMethod
    public void authorize(PluginCall call) {
        List<Scope> scopes = new ArrayList<>();
        JSArray arr = call.getArray("scopes", new JSArray());
        for (int i = 0; i < arr.length(); i++) scopes.add(new Scope(arr.optString(i)));
        boolean interactive = Boolean.TRUE.equals(call.getBoolean("interactive", false));
        AuthorizationRequest req = AuthorizationRequest.builder().setRequestedScopes(scopes).build();
        Identity.getAuthorizationClient(getActivity()).authorize(req)
            .addOnSuccessListener(r -> {
                if (r.hasResolution()) {
                    if (!interactive || r.getPendingIntent() == null) { call.resolve(new JSObject()); return; }
                    pending = call;
                    launcher.launch(new IntentSenderRequest.Builder(r.getPendingIntent().getIntentSender()).build());
                } else call.resolve(toJs(r));
            })
            .addOnFailureListener(e -> call.reject(e.getMessage() != null ? e.getMessage() : "Sign-in failed"));
    }

    private static JSObject toJs(AuthorizationResult r) {
        JSObject o = new JSObject();
        o.put("accessToken", r.getAccessToken());
        JSArray granted = new JSArray();
        for (String s : r.getGrantedScopes()) granted.put(s);
        o.put("grantedScopes", granted);
        return o;
    }
}
