import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/product.dart';
import '../models/store.dart';
import '../services/api_service.dart';
import 'barcode_scanner_screen.dart';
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
  final _scrollCtrl = ScrollController();

  late String _pin;
  late Set<String> _storeProductIds;
  late Map<String, int> _quantities;

  List<CategoryItem> _categories = [];
  List<Product> _products = [];
  String _l0Cat = '';
  String _l1Cat = '';
  int _page = 1;
  bool _loading = true;
  bool _loadingMore = false;
  bool _hasMore = true;
  final Set<String> _pendingIds = {};

  @override
  void initState() {
    super.initState();
    _pin = widget.pin;
    _storeProductIds = widget.store.productIds.toSet();
    _quantities = Map<String, int>.from(widget.store.quantities);
    _scrollCtrl.addListener(_onScroll);
    _init();
  }

  void _onScroll() {
    if (_scrollCtrl.position.pixels >= _scrollCtrl.position.maxScrollExtent - 300) {
      if (!_loading && !_loadingMore && _hasMore) {
        _loadProducts(append: true);
      }
    }
  }

  Future<void> _init() async {
    try {
      final cats = await _api.fetchCategories();
      if (mounted) setState(() => _categories = cats.take(25).toList());
    } catch (_) {}
    await _loadProducts(append: false);
  }

  Future<void> _loadProducts({required bool append}) async {
    if (append) {
      setState(() => _loadingMore = true);
      _page++;
    } else {
      setState(() {
        _loading = true;
        _page = 1;
        _hasMore = true;
      });
    }

    try {
      final rows = await _api.fetchProducts(
        page: _page,
        limit: 20,
        query: _searchCtrl.text,
        l0Cat: _l0Cat,
        l1Cat: _l1Cat,
      );
      if (!mounted) return;
      setState(() {
        _products = append ? [..._products, ...rows] : rows;
        _hasMore = rows.length >= 20;
      });
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error loading catalogue: $e')),
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          _loading = false;
          _loadingMore = false;
        });
      }
    }
  }

  Future<void> _updateProduct(Product product, String action, {int? quantity}) async {
    final pid = product.productId;
    setState(() => _pendingIds.add(pid));
    try {
      final updated = await _api.updateStoreProduct(
        storeSlug: widget.store.slug,
        pin: _pin,
        productId: pid,
        action: action,
        quantity: quantity,
      );
      if (!mounted) return;
      setState(() {
        _storeProductIds = updated.productIds.toSet();
        _quantities = Map<String, int>.from(updated.quantities);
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

  Future<void> _scanBarcode() async {
    final code = await Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => const BarcodeScannerScreen()),
    );
    if (!mounted || code == null || code.isEmpty) return;

    _searchCtrl.text = code;
    await _loadProducts(append: false);

    if (!mounted) return;
    if (_products.isNotEmpty) {
      final p = _products.first;
      await _showQuantityDialog(p);
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Scanned "$code". Search by product name to select & set quantity.'),
        ),
      );
    }
  }

  Future<void> _showQuantityDialog(Product product) async {
    final qtyCtrl = TextEditingController(
      text: (_quantities[product.productId] ?? 10).toString(),
    );
    final confirmed = await showDialog<int>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(product.productName, maxLines: 2, overflow: TextOverflow.ellipsis),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('${product.brand} • ${product.variant} • ₹${product.price.toStringAsFixed(0)}'),
            const SizedBox(height: 12),
            TextField(
              controller: qtyCtrl,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Stock Quantity',
                border: OutlineInputBorder(),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () {
              final q = int.tryParse(qtyCtrl.text.trim()) ?? 10;
              Navigator.pop(ctx, q);
            },
            child: const Text('Save to Store'),
          ),
        ],
      ),
    );
    if (confirmed != null) {
      await _updateProduct(product, 'set_qty', quantity: confirmed);
    }
  }

  Future<void> _openCuratedListsSheet() async {
    List<CuratedList> lists = [];
    try {
      lists = await _api.fetchCuratedLists();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
      }
      return;
    }
    if (!mounted) return;

    await showModalBottomSheet<void>(
      context: context,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Import Admin Curated Lists',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 10),
            if (lists.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 16),
                child: Text('No curated lists created by Admin yet.'),
              )
            else
              ...lists.map(
                (l) => ListTile(
                  title: Text(l.name, style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text('${l.count} items • ${l.description}'),
                  trailing: FilledButton(
                    onPressed: () async {
                      Navigator.pop(ctx);
                      try {
                        final updated = await _api.importCuratedList(
                          storeSlug: widget.store.slug,
                          pin: _pin,
                          listId: l.id,
                        );
                        if (!mounted) return;
                        setState(() {
                          _storeProductIds = updated.productIds.toSet();
                          _quantities = Map<String, int>.from(updated.quantities);
                        });
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(content: Text('Imported "${l.name}" (${l.count} items)')),
                        );
                      } catch (e) {
                        if (mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
                        }
                      }
                    },
                    child: const Text('Import'),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _openChangePinDialog() async {
    final curCtrl = TextEditingController();
    final newCtrl = TextEditingController();
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Change 4-Digit PIN'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: curCtrl,
              obscureText: true,
              keyboardType: TextInputType.number,
              maxLength: 4,
              decoration: const InputDecoration(labelText: 'Current PIN', border: OutlineInputBorder()),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: newCtrl,
              obscureText: true,
              keyboardType: TextInputType.number,
              maxLength: 4,
              decoration: const InputDecoration(labelText: 'New 4-Digit PIN', border: OutlineInputBorder()),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              final cur = curCtrl.text.trim();
              final nxt = newCtrl.text.trim();
              try {
                await _api.changePin(storeSlug: widget.store.slug, currentPin: cur, newPin: nxt);
                final prefs = await SharedPreferences.getInstance();
                await prefs.setString('shopkeeper_pin', nxt);
                if (!mounted) return;
                setState(() => _pin = nxt);
                Navigator.pop(ctx);
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Shopkeeper PIN updated ✓')),
                );
              } catch (e) {
                if (mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
                  );
                }
              }
            },
            child: const Text('Update PIN'),
          ),
        ],
      ),
    );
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
    _scrollCtrl.dispose();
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
            tooltip: 'Scan Barcode',
            icon: const Icon(Icons.qr_code_scanner),
            onPressed: _scanBarcode,
          ),
          IconButton(
            tooltip: 'Import Curated Lists',
            icon: const Icon(Icons.playlist_add),
            onPressed: _openCuratedListsSheet,
          ),
          IconButton(
            tooltip: 'Change PIN',
            icon: const Icon(Icons.key),
            onPressed: _openChangePinDialog,
          ),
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
                hintText: 'Search 11,400+ products or scan barcode...',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    IconButton(
                      icon: const Icon(Icons.qr_code_scanner, color: Color(0xFF3C006B)),
                      onPressed: _scanBarcode,
                    ),
                    IconButton(
                      icon: const Icon(Icons.arrow_forward),
                      onPressed: () => _loadProducts(append: false),
                    ),
                  ],
                ),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: BorderSide.none,
                ),
                contentPadding: const EdgeInsets.symmetric(vertical: 10),
              ),
              onSubmitted: (_) => _loadProducts(append: false),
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
                        });
                        _loadProducts(append: false);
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
                          });
                          _loadProducts(append: false);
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
                    controller: _scrollCtrl,
                    padding: const EdgeInsets.all(12),
                    gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: 2,
                      mainAxisSpacing: 10,
                      crossAxisSpacing: 10,
                      childAspectRatio: 0.62,
                    ),
                    itemCount: _products.length + (_loadingMore ? 2 : 0),
                    itemBuilder: (context, idx) {
                      if (idx >= _products.length) {
                        return const Center(child: CircularProgressIndicator());
                      }
                      final p = _products[idx];
                      final inStore = _storeProductIds.contains(p.productId);
                      final qty = _quantities[p.productId] ?? 10;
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
                                  if (!inStore)
                                    FilledButton(
                                      style: FilledButton.styleFrom(
                                        backgroundColor: const Color(0xFFFF3269),
                                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                        minimumSize: const Size(0, 32),
                                      ),
                                      onPressed: busy ? null : () => _updateProduct(p, 'add', quantity: 10),
                                      child: Text(
                                        busy ? '...' : '+ ADD',
                                        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700),
                                      ),
                                    )
                                  else
                                    Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        InkWell(
                                          onTap: busy ? null : () => _updateProduct(p, 'set_qty', quantity: qty - 1),
                                          child: const Padding(
                                            padding: EdgeInsets.all(4),
                                            child: Icon(Icons.remove_circle_outline, size: 18, color: Color(0xFF0C831F)),
                                          ),
                                        ),
                                        Text('$qty', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12)),
                                        InkWell(
                                          onTap: busy ? null : () => _updateProduct(p, 'set_qty', quantity: qty + 1),
                                          child: const Padding(
                                            padding: EdgeInsets.all(4),
                                            child: Icon(Icons.add_circle_outline, size: 18, color: Color(0xFF0C831F)),
                                          ),
                                        ),
                                      ],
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
        ],
      ),
    );
  }
}
