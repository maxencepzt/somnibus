package expo.modules.somnibusnative.core

/**
 * État de l'application vu du natif. `isInForeground` est tenu à jour par le module Expo
 * (OnActivityEntersForeground / OnActivityEntersBackground de l'activité React).
 */
object AppState {
  @Volatile
  var isInForeground: Boolean = false

  fun now(): Double = System.currentTimeMillis().toDouble()
}
