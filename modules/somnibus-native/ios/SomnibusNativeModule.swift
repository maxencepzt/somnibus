import ExpoModulesCore

public class SomnibusNativeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SomnibusNative")

    Events("onChange")

    Function("hello") {
      return "Hello world! 👋"
    }

    AsyncFunction("setValueAsync") { (value: String) in
      self.sendEvent("onChange", [
        "value": value
      ])
    }
  }
}
