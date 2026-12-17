import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/product.dart';
import '../models/store.dart';
import '../services/api_service.dart';
import 'login_screen.dart';

class CatalogueScreen extends StatefulWidget {
  final Store store;
  final String pin;

  const CatalogueScreen({super.key, required this.store, required this.pin});

  @override
  State<CatalogueScreen> createState() => _CatalogueScreenState();
}

class _CatalogueScreenState extends State<CatalogueScreen> {
  final _api = ApiService();
  final _searchCtrl = TextEditingController();
  late Set<String> _storeProductIds;
  List<CategoryItem> _categories = [];
  List<Product> _products = [];
  String _l0Cat = '';
  String _l1Cat = '';
  int _page = 1;
  bool _loading = true;
  final Set<String> _pendingIds = {};

  @override
  void initState() {
    super.initState();
    _storeProductIds = widget.store.productIds.toSet();
    _init();
  }

  Future<void> _init() async {
    try {
      final cats = await _api.fetchCategories();
      if (mounted) setState(() => _categories = cats.take(20).toList());
    } catch (_) {}
    await _loadProducts();
  }

  Future<void> _loadProducts() async {
    setState(() => _loading = true);
    try {
      final rows = await _api.fetchProducts(
        page: _page,
        limit: 20,
        query: _searchCtrl.text,
        l0Cat: _l0Cat,
        l1Cat: _l1Cat,
      );
      if (mounted) setState(() => _products = rows);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error loading catalogue: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _toggleProduct(Product product) async {
    final pid = product.productId;
    final currentlyInStore = _storeProductIds.contains(pid);
    setState(() => _pendingIds.add(pid));
    try {
      final updated = await _api.toggleStoreProduct(
        storeSlug: widget.store.slug,
        pin: widget.pin,
        productId: pid,
        add: !currentlyInStore,
      );
      if (!mounted) return;
      setState(() {
        _storeProductIds = updated.productIds.toSet();
      });
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to update: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _pendingIds.remove(pid));
    }
  }

  Future<void> _logout() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('shopkeeper_slug');
    await prefs.remove('shopkeeper_pin');
    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      MaterialPageRoute(builder: (_) => const LoginScreen()),
    );
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF6F4FA),
      appBar: AppBar(
        backgroundColor: const Color(0xFF3C006B),
        foregroundColor: Colors.white,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(widget.store.name, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
            Text(
              '${_storeProductIds.length} products in your store',
              style: const TextStyle(fontSize: 12, color: Colors.white70),
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Logout',
            icon: const Icon(Icons.logout),
            onPressed: _logout,
          ),
        ],
      ),
      body: Column(
        children: [
          Container(
            color: const Color(0xFF3C006B),
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
            child: TextField(
              controller: _searchCtrl,
              style: const TextStyle(color: Colors.black87),
              decoration: InputDecoration(
                filled: true,
                fillColor: Colors.white,
                hintText: 'Search 11,400+ products to add...',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: IconButton(
                  icon: const Icon(Icons.arrow_forward),
                  onPressed: () {
                    _page = 1;
                    _loadProducts();
                  },
                ),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: BorderSide.none,
                ),
                contentPadding: const EdgeInsets.symmetric(vertical: 10),
              ),
              onSubmitted: (_) {
                _page = 1;
                _loadProducts();
              },
            ),
          ),
          if (_categories.isNotEmpty)
            SizedBox(
              height: 46,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                children: [
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: ChoiceChip(
                      label: const Text('All'),
                      selected: _l0Cat.isEmpty && _l1Cat.isEmpty,
                      onSelected: (_) {
                        setState(() {
                          _l0Cat = '';
                          _l1Cat = '';
                          _page = 1;
                        });
                        _loadProducts();
                      },
                    ),
                  ),
                  ..._categories.map((cat) {
                    final selected = _l0Cat == cat.l0Cat && _l1Cat == cat.l1Cat;
                    return Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: ChoiceChip(
                        label: Text(cat.categorySlug.replaceAll('-', ' ')),
                        selected: selected,
                        onSelected: (_) {
                          setState(() {
                            _l0Cat = cat.l0Cat;
                            _l1Cat = cat.l1Cat;
                            _page = 1;
                          });
                          _loadProducts();
                        },
                      ),
                    );
                  }),
                ],
              ),
            ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : GridView.builder(
                    padding: const EdgeInsets.all(12),
                    gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: 2,
                      mainAxisSpacing: 10,
                      crossAxisSpacing: 10,
                      childAspectRatio: 0.66,
                    ),
                    itemCount: _products.length,
                    itemBuilder: (context, idx) {
                      final p = _products[idx];
                      final inStore = _storeProductIds.contains(p.productId);
                      final busy = _pendingIds.contains(p.productId);
                      return Card(
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                        child: Padding(
                          padding: const EdgeInsets.all(8),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(
                                child: Center(
                                  child: p.imageUrl.isNotEmpty
                                      ? Image.network(p.imageUrl, fit: BoxFit.contain)
                                      : const Icon(Icons.shopping_bag_outlined, size: 42),
                                ),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                p.brand,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 11, color: Colors.black54, fontWeight: FontWeight.w600),
                              ),
                              Text(
                                p.productName,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
                              ),
                              Text(
                                p.variant,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 11, color: Colors.black54),
                              ),
                              const SizedBox(height: 6),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(
                                    '₹${p.price.toStringAsFixed(0)}',
                                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14),
                                  ),
                                  FilledButton(
                                    style: FilledButton.styleFrom(
                                      backgroundColor: inStore ? const Color(0xFF0C831F) : const Color(0xFFFF3269),
                                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                      minimumSize: const Size(0, 32),
                                    ),
                                    onPressed: busy ? null : () => _toggleProduct(p),
                                    child: Text(
                                      busy ? '...' : (inStore ? 'IN STORE ✓' : '+ ADD'),
                                      style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700),
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                OutlinedButton(
                  onPressed: _page > 1
                      ? () {
                          _page--;
                          _loadProducts();
                        }
                      : null,
                  child: const Text('Previous'),
                ),
                Text('Page $_page', style: const TextStyle(fontWeight: FontWeight.w700)),
                OutlinedButton(
                  onPressed: _products.length >= 20
                      ? () {
                          _page++;
                          _loadProducts();
                        }
                      : null,
                  child: const Text('Next'),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
