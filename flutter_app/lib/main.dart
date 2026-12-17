import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'screens/catalogue_screen.dart';
import 'screens/login_screen.dart';
import 'services/api_service.dart';

void main() {
  runApp(const FreshCartShopkeeperApp());
}

class FreshCartShopkeeperApp extends StatelessWidget {
  const FreshCartShopkeeperApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'FreshCart Shopkeeper',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF3C006B),
          primary: const Color(0xFF3C006B),
          secondary: const Color(0xFFFF3269),
        ),
        useMaterial3: true,
      ),
      home: const _AuthGate(),
    );
  }
}

class _AuthGate extends StatefulWidget {
  const _AuthGate();

  @override
  State<_AuthGate> createState() => _AuthGateState();
}

class _AuthGateState extends State<_AuthGate> {
  final _api = ApiService();

  Future<Widget> _resolveStartScreen() async {
    final prefs = await SharedPreferences.getInstance();
    final slug = prefs.getString('shopkeeper_slug');
    final pin = prefs.getString('shopkeeper_pin');
    if (slug != null && pin != null) {
      try {
        final store = await _api.loginShopkeeper(storeSlug: slug, pin: pin);
        return CatalogueScreen(store: store, pin: pin);
      } catch (_) {
        await prefs.remove('shopkeeper_slug');
        await prefs.remove('shopkeeper_pin');
      }
    }
    return const LoginScreen();
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Widget>(
      future: _resolveStartScreen(),
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const Scaffold(
            body: Center(child: CircularProgressIndicator()),
          );
        }
        return snapshot.data ?? const LoginScreen();
      },
    );
  }
}
