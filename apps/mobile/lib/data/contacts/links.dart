abstract interface class ContactLinks {
  Future<bool> call(String number);
  Future<bool> directions(String address);
  Future<bool> coordinates(double lat, double lng);
}
