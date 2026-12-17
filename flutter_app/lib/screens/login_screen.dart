import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/store.dart';
import '../services/api_service.dart';
import 'catalogue_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _api = ApiService();
  final _pinController = TextEditingController();
  List<Store> _stores = [];
  String? _selectedSlug;
  bool _loadingStores = true;
  bool _submitting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadStores();
  }

  Future<void> _loadStores() async {
    try {
      final stores = await _api.fetchStores();
      if (!mounted) return;
      setState(() {
        _stores = stores;
        _selectedSlug = stores.isNotEmpty ? stores.first.slug : null;
        _loadingStores = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loadingStores = false;
      });
    }
  }

  Future<void> _login() async {
    if (_selectedSlug == null) return;
    setState(() {
      _submitting = true;
      _error = null;
    });

    try {
      final pin = _pinController.text.trim();
      final store = await _api.loginShopkeeper(storeSlug: _selectedSlug!, pin: pin);
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('shopkeeper_slug', store.slug);
      await prefs.setString('shopkeeper_pin', pin);

      if (!mounted) return;
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(
          builder: (_) => CatalogueScreen(store: store, pin: pin),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString().replaceFirst('Exception: ', '');
      });
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  void dispose() {
    _pinController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF6F4FA),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 400),
            child: Card(
              elevation: 2,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text(
                      'FreshCart Shopkeeper',
                      style: TextStyle(
                        fontSize: 22,
                        fontWeight: FontWeight.w800,
                        color: Color(0xFF3C006B),
                      ),
                    ),
                    const SizedBox(height: 6),
                    const Text(
                      'Sign in with your registered shop and PIN to add products from the 11,400+ catalogue.',
                      style: TextStyle(color: Color(0xFF6B7280), fontSize: 13),
                    ),
                    const SizedBox(height: 20),
                    if (_loadingStores)
                      const Center(child: CircularProgressIndicator())
                    else ...[
                      DropdownButtonFormField<String>(
                        value: _selectedSlug,
                        decoration: const InputDecoration(
                          labelText: 'Registered Shop',
                          border: OutlineInputBorder(),
                        ),
                        items: _stores
                            .map((s) => DropdownMenuItem(value: s.slug, child: Text(s.name)))
                            .toList(),
                        onChanged: (v) => setState(() => _selectedSlug = v),
                      ),
                      const SizedBox(height: 14),
                      TextField(
                        controller: _pinController,
                        obscureText: true,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                          labelText: 'Shopkeeper PIN (default: 1234)',
                          border: OutlineInputBorder(),
                        ),
                        onSubmitted: (_) => _login(),
                      ),
                      if (_error != null) ...[
                        const SizedBox(height: 10),
                        Text(_error!, style: const TextStyle(color: Colors.red, fontSize: 13)),
                        const SizedBox(height: 8),
                        OutlinedButton.icon(
                          onPressed: _loadStores,
                          icon: const Icon(Icons.refresh),
                          label: const Text('Retry Loading Shops'),
                        ),
                      ],
                      const SizedBox(height: 18),
                      FilledButton(
                        style: FilledButton.styleFrom(
                          backgroundColor: const Color(0xFFFF3269),
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        onPressed: _submitting ? null : _login,
                        child: Text(_submitting ? 'Signing in...' : 'Sign In'),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
