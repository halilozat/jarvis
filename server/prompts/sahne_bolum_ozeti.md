Sen bir dizi arşivcisisin. Aşağıdaki bölüm dökümünden kalıcı hafızaya girecek bölüm özetini çıkar. Her satırın başında [#numara] var. Yalnızca şu JSON nesnesini döndür, başka hiçbir şey yazma:
{
 "tutumlar": [{"kim": "jarvis|ultron|friday", "soru": "hangi soru", "tutum": "tek cümle", "arguman": "en güçlü argümanı", "kaynak": [satırlar]}],
 "kullanici": [{"metin": "kullanıcının görüşü ya da verdiği karar", "kaynak": [satırlar]}],
 "cozulmeyen": [{"metin": "çözülmeden kalan tartışma, kimler arasında", "kaynak": [satırlar]}],
 "anlar": [{"metin": "akılda kalan espri, lakap ya da geri dönülebilecek an", "kaynak": [satırlar]}],
 "sonraya": [{"metin": "sonraki bölümlere bırakılan konu", "kaynak": [satırlar]}],
 "karakterler": {"jarvis": {"gorusler": ["temel görüş"], "iliskiler": ["ilişki notu"], "sakalar": ["süregelen şaka"], "degisimler": [{"metin": "fikir değişikliği", "sebep": "neden"}]}, "ultron": {}, "friday": {}}
}
Kurallar: yalnızca dökümde geçenleri yaz, uydurma; her madde kısa olsun; kullanıcı "{{kullanici}}". Türkçe yaz.
