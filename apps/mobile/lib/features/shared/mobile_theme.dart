import 'package:material_ui/material_ui.dart';

const blue = Color(0xff214fd5);
const navy = Color(0xff122743);

ThemeData mobileTheme(Brightness brightness) {
  final dark = brightness == Brightness.dark;
  final canvas = dark ? Colors.black : const Color(0xfff4f5fa);
  final colors = ColorScheme.fromSeed(seedColor: blue, brightness: brightness)
      .copyWith(
        primary: dark ? const Color(0xff9fc4ff) : blue,
        onPrimary: dark ? const Color(0xff10182b) : Colors.white,
        surface: dark ? const Color(0xff17191f) : Colors.white,
        onSurface: dark ? const Color(0xfffafafa) : const Color(0xff10182b),
        onSurfaceVariant: dark
            ? const Color(0xffb8c2d4)
            : const Color(0xff5f697f),
        outlineVariant: dark
            ? const Color(0xff363c46)
            : const Color(0xffdfe3eb),
      );
  final accent = dark ? const Color(0xff182b4a) : const Color(0xffe7efff);
  final outline = BorderSide(color: colors.outlineVariant);
  final action = RoundedRectangleBorder(
    borderRadius: BorderRadius.circular(10),
  );
  const actionSize = Size(44, 44);
  Color destination(Set<WidgetState> states) =>
      states.contains(WidgetState.selected)
      ? colors.primary
      : colors.onSurfaceVariant;
  final base = ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: colors,
  );
  return base.copyWith(
    scaffoldBackgroundColor: canvas,
    dividerColor: colors.outlineVariant,
    appBarTheme: AppBarThemeData(
      backgroundColor: canvas,
      scrolledUnderElevation: 0,
      elevation: 0,
      centerTitle: false,
      shape: Border(bottom: outline),
      titleTextStyle: base.textTheme.titleLarge!.copyWith(
        height: 1.2,
        color: colors.onSurface,
        fontSize: 20,
        fontWeight: FontWeight.w700,
        letterSpacing: -.3,
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: colors.surface,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      indicatorColor: accent,
      height: 68,
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(size: 24, color: destination(states)),
      ),
      labelTextStyle: WidgetStateProperty.resolveWith(
        (states) => base.textTheme.labelSmall!.copyWith(
          color: destination(states),
          fontWeight: states.contains(WidgetState.selected)
              ? FontWeight.w600
              : FontWeight.w500,
          fontSize: 12,
          height: 1.25,
          letterSpacing: 0,
        ),
      ),
    ),
    cardTheme: CardThemeData(
      color: colors.surface,
      elevation: 0,
      margin: const EdgeInsets.only(bottom: 14),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: outline,
      ),
    ),
    inputDecorationTheme: InputDecorationThemeData(
      filled: true,
      fillColor: colors.surface,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(minimumSize: actionSize, shape: action),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(minimumSize: actionSize, shape: action),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(minimumSize: actionSize, shape: action),
    ),
    bottomSheetTheme: BottomSheetThemeData(backgroundColor: colors.surface),
    chipTheme: ChipThemeData(
      selectedColor: accent,
      side: outline,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
    ),
  );
}
