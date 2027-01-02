package ch.clinks.clinks_mobile

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterFragmentActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import kotlin.math.roundToInt

class MainActivity : FlutterFragmentActivity() {
    private val locationChannel = "ch.clinks.clinks_mobile/location"
    private val locationRequestCode = 4107
    private val locationTimeoutMs = 6_000L
    private val freshLocationMaxAgeMs = 120_000L

    private val mainHandler = Handler(Looper.getMainLooper())
    private var pendingResult: MethodChannel.Result? = null
    private var cancellationSignal: CancellationSignal? = null
    private var legacyListener: LocationListener? = null
    private var timeoutRunnable: Runnable? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, locationChannel)
            .setMethodCallHandler { call, result ->
                if (call.method != "getCurrentPosition") {
                    result.notImplemented()
                    return@setMethodCallHandler
                }
                if (pendingResult != null) {
                    result.success(null)
                    return@setMethodCallHandler
                }
                pendingResult = result
                if (hasLocationPermission()) {
                    fetchCurrentLocation()
                } else {
                    ActivityCompat.requestPermissions(
                        this,
                        arrayOf(
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION,
                        ),
                        locationRequestCode,
                    )
                }
            }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != locationRequestCode) return
        if (grantResults.any { it == PackageManager.PERMISSION_GRANTED } && hasLocationPermission()) {
            fetchCurrentLocation()
        } else {
            finishLocation(null)
        }
    }

    override fun onDestroy() {
        cancelActiveLookup()
        pendingResult = null
        super.onDestroy()
    }

    private fun hasLocationPermission(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED

    @SuppressLint("MissingPermission")
    private fun fetchCurrentLocation() {
        val manager = getSystemService(LOCATION_SERVICE) as? LocationManager
        if (manager == null) {
            finishLocation(null)
            return
        }
        val provider = selectProvider(manager)
        if (provider == null) {
            finishLocation(latestKnownLocation(manager))
            return
        }

        val timeout = Runnable { finishLocation(latestKnownLocation(manager)) }
        timeoutRunnable = timeout
        mainHandler.postDelayed(timeout, locationTimeoutMs)

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val signal = CancellationSignal()
                cancellationSignal = signal
                manager.getCurrentLocation(provider, signal, mainExecutor) { location ->
                    finishLocation(location ?: latestKnownLocation(manager))
                }
            } else {
                val listener = object : LocationListener {
                    override fun onLocationChanged(location: Location) {
                        finishLocation(location)
                    }

                    @Deprecated("Deprecated in Java")
                    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
                    override fun onProviderEnabled(provider: String) {}
                    override fun onProviderDisabled(provider: String) {}
                }
                legacyListener = listener
                @Suppress("DEPRECATION")
                manager.requestSingleUpdate(provider, listener, Looper.getMainLooper())
            }
        } catch (_: SecurityException) {
            finishLocation(null)
        } catch (_: Exception) {
            finishLocation(latestKnownLocation(manager))
        }
    }

    private fun selectProvider(manager: LocationManager): String? {
        val fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        if (fine && isEnabled(manager, LocationManager.GPS_PROVIDER)) return LocationManager.GPS_PROVIDER
        if (isEnabled(manager, LocationManager.NETWORK_PROVIDER)) return LocationManager.NETWORK_PROVIDER
        if (isEnabled(manager, LocationManager.GPS_PROVIDER)) return LocationManager.GPS_PROVIDER
        return null
    }

    private fun isEnabled(manager: LocationManager, provider: String): Boolean =
        try {
            manager.isProviderEnabled(provider)
        } catch (_: Exception) {
            false
        }

    @SuppressLint("MissingPermission")
    private fun latestKnownLocation(manager: LocationManager): Location? {
        val now = System.currentTimeMillis()
        return listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
            .mapNotNull { provider ->
                try {
                    manager.getLastKnownLocation(provider)
                } catch (_: Exception) {
                    null
                }
            }
            .filter { now - it.time <= freshLocationMaxAgeMs }
            .maxByOrNull { it.time }
    }

    private fun cancelActiveLookup() {
        timeoutRunnable?.let { mainHandler.removeCallbacks(it) }
        timeoutRunnable = null
        cancellationSignal?.cancel()
        cancellationSignal = null
        legacyListener?.let { listener ->
            (getSystemService(LOCATION_SERVICE) as? LocationManager)?.removeUpdates(listener)
        }
        legacyListener = null
    }

    private fun finishLocation(location: Location?) {
        cancelActiveLookup()
        val result = pendingResult ?: return
        pendingResult = null
        if (location == null) {
            result.success(null)
            return
        }
        val payload = hashMapOf<String, Any?>(
            "lat" to location.latitude,
            "lng" to location.longitude,
            "accuracyM" to if (location.hasAccuracy()) {
                location.accuracy.roundToInt().coerceIn(0, 100_000)
            } else {
                null
            },
        )
        result.success(payload)
    }
}
