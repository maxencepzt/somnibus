package expo.modules.somnibusnative.core

/**
 * Erreur métier native avec un code stable (ex. "ERR_EXACT_ALARM_DENIED"), convertie en
 * CodedException par le module : la promesse JS est rejetée avec ce code.
 */
class SomnibusError(
  val code: String,
  message: String,
  cause: Throwable? = null
) : Exception(message, cause)
