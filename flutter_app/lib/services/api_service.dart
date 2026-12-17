import 'dart:convert';
import 'package:http/http.dart' as http;

import '../models/product.dart';
import '../models/store.dart';

class ApiService {
  static const String catalogueBase = 'https://grocery.dhyeyp254.workers.dev';
  static const String backendBase = 'https://grocery.dhyeyp254.workers.dev';

  Future<List<Store>> fetchStores() async {
    final res = await http.get(Uri.parse('$backendBase/stores'));
    if (res.statusCode != 200) {
      throw Exception('Failed to load stores (${res.statusCode})');
    }
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    final list = data['stores'] as List<dynamic>? ?? [];
    return list.map((e) => Store.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<Store> loginShopkeeper({required String storeSlug, required String pin}) async {
    final res = await http.post(
      Uri.parse('$backendBase/shopkeeper/login'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'storeSlug': storeSlug, 'pin': pin}),
    );
    if (res.statusCode != 200) {
      final err = jsonDecode(res.body) as Map<String, dynamic>;
      throw Exception(err['detail'] ?? 'Invalid Shopkeeper PIN');
    }
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    return Store.fromJson(data['store'] as Map<String, dynamic>);
  }

  Future<List<CategoryItem>> fetchCategories() async {
    final res = await http.get(Uri.parse('$catalogueBase/categories'));
    if (res.statusCode != 200) {
      throw Exception('Failed to load categories');
    }
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    final list = data['categories'] as List<dynamic>? ?? [];
    return list.map((e) => CategoryItem.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<List<Product>> fetchProducts({
    int page = 1,
    int limit = 20,
    String query = '',
    String l0Cat = '',
    String l1Cat = '',
  }) async {
    final Uri uri;
    if (query.trim().isNotEmpty) {
      uri = Uri.parse(
        '$catalogueBase/search?q=${Uri.encodeQueryComponent(query.trim())}&page=$page&limit=$limit',
      );
    } else {
      final params = <String, String>{
        'page': '$page',
        'limit': '$limit',
        if (l0Cat.isNotEmpty) 'l0_cat': l0Cat,
        if (l1Cat.isNotEmpty) 'l1_cat': l1Cat,
      };
      uri = Uri.parse('$catalogueBase/products').replace(queryParameters: params);
    }

    final res = await http.get(uri);
    if (res.statusCode != 200) {
      throw Exception('Failed to load products (${res.statusCode})');
    }
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    final list = data['products'] as List<dynamic>? ?? [];
    return list.map((e) => Product.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<Store> toggleStoreProduct({
    required String storeSlug,
    required String pin,
    required String productId,
    required bool add,
  }) async {
    final res = await http.post(
      Uri.parse('$backendBase/shopkeeper/stores/$storeSlug/products'),
      headers: {
        'Content-Type': 'application/json',
        'X-Shopkeeper-Pin': pin,
      },
      body: jsonEncode({
        'product_id': productId,
        'action': add ? 'add' : 'remove',
      }),
    );
    if (res.statusCode != 200) {
      throw Exception('Failed to update store inventory (${res.statusCode})');
    }
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    return Store.fromJson(data['store'] as Map<String, dynamic>);
  }
}
