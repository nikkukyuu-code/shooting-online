/* スペーストリックバトル — リプレイ（端末内保存）
 *
 * 記録: 対戦中に renderFrame() へ渡しているものと同じ「描画用の状態」（自分の画面 state・COM 画面 botSnap・
 *       対人戦の相手画面 remoteSnap・待機フラグ・残り時間・カウントダウン・K.O. 表示・画面サイズ）を
 *       約30回/秒、「前のコマからの差分」（5秒ごとに全量のキーフレーム）として記録し、
 *       gzip（CompressionStream）でその場で圧縮。対戦が終わったら IndexedDB に保存する。
 *       → 乱数・可変フレーム時間・通信の遅れに左右されず、見た目は実際の対戦そのもの。
 * 再生: 保存した状態を同じ renderFrame() に渡して描くだけ（時計 performance.now も記録時の時刻に合わせる）。
 *       ゲームの処理（当たり判定・PT・勝率・ランキング・対戦数・訪問ログ・デッキ保存）は一切動かない。
 * 保存: 履歴は最新3件（4件目で一番古いものを削除）、ベストプレイは7件まで（履歴からコピー、手動削除）。
 */
import { renderFrame, prepareMatchAssets, isMatchPrepDone, resetDrawState } from './render.js?v=20261213005656';

/* ---------------- 17 languages (own table; elements carry data-nk-noi18n) ---------------- */
const T = {"ja":{"title":"リプレイ","desc":"リプレイはこの端末に保存されます（履歴は最新3件まで自動保存）","tabH":"履歴（最大3件）","tabB":"ベストプレイ（最大7件）","emptyH":"まだ履歴はありません。対戦が終わると自動で保存されます。","emptyB":"ベストプレイはまだありません。履歴か対戦結果の画面から保存できます。","play":"▶ 再生","toBest":"★ ベストに保存","inBest":"★ 保存済み","del":"削除","delQ":"本当に削除？","full":"ベストプレイがいっぱいです（7件）。不要なものを削除してから保存してください。","savedOk":"ベストプレイに保存しました","deleted":"削除しました","noDb":"この端末（ブラウザ）ではリプレイを保存できません","loadNg":"リプレイを読み込めませんでした","saveNg":"リプレイを保存できませんでした","normal":"普通レベル","strong":"ランカーレベル","mission":"ミッション","pvp":"対人戦","tutorial":"チュートリアル","win":"勝ち","lose":"負け","life":"ライフ","back":"◀ 戻る","menu":"メニューへ","q":"🎬 リプレイを見ますか？","watch":"▶ リプレイを見る","saveBest":"★ ベストプレイに保存","saving":"リプレイを保存中…","loading":"読み込み中…","exit":"✕ 終了","ended":"リプレイ終了","again":"↻ もう一度見る","list":"リプレイ一覧","aPlay":"再生","aPause":"一時停止","aSpeed":"再生速度","aSeek":"再生位置"},"en":{"title":"Replay","desc":"Replays are saved on this device (the latest 3 matches are kept automatically)","tabH":"History (max 3)","tabB":"Best Plays (max 7)","emptyH":"No history yet. Matches are saved automatically when they end.","emptyB":"No Best Plays yet. Save one from History or the result screen.","play":"▶ Play","toBest":"★ Save as Best","inBest":"★ Saved","del":"Delete","delQ":"Delete?","full":"Best Plays are full (7). Delete one you no longer need first.","savedOk":"Saved to Best Plays","deleted":"Deleted","noDb":"Replays can’t be saved in this browser","loadNg":"Could not load the replay","saveNg":"Could not save the replay","normal":"Normal Level","strong":"Ranker Level","mission":"Mission","pvp":"PvP","tutorial":"Tutorial","win":"Win","lose":"Loss","life":"Life","back":"◀ Back","menu":"To Menu","q":"🎬 Watch the replay?","watch":"▶ Watch Replay","saveBest":"★ Save as Best Play","saving":"Saving replay…","loading":"Loading…","exit":"✕ Exit","ended":"Replay finished","again":"↻ Watch Again","list":"Replay List","aPlay":"Play","aPause":"Pause","aSpeed":"Speed","aSeek":"Position"},"zh-Hans":{"title":"回放","desc":"回放保存在本设备上（自动保留最近3场）","tabH":"历史（最多3条）","tabB":"精彩回放（最多7条）","emptyH":"还没有历史记录。对战结束后会自动保存。","emptyB":"还没有精彩回放。可从历史或对战结果画面保存。","play":"▶ 播放","toBest":"★ 存为精彩","inBest":"★ 已保存","del":"删除","delQ":"确定删除？","full":"精彩回放已满（7条）。请先删除不需要的回放。","savedOk":"已保存到精彩回放","deleted":"已删除","noDb":"此浏览器无法保存回放","loadNg":"无法读取回放","saveNg":"无法保存回放","normal":"普通级","strong":"排名级","mission":"任务","pvp":"对人战","tutorial":"教程","win":"胜","lose":"负","life":"生命","back":"◀ 返回","menu":"前往菜单","q":"🎬 要观看回放吗？","watch":"▶ 观看回放","saveBest":"★ 保存为精彩回放","saving":"正在保存回放…","loading":"读取中…","exit":"✕ 结束","ended":"回放结束","again":"↻ 再看一次","list":"回放列表","aPlay":"播放","aPause":"暂停","aSpeed":"速度","aSeek":"进度"},"zh-Hant":{"title":"重播","desc":"重播儲存在本裝置上（自動保留最近3場）","tabH":"歷史（最多3筆）","tabB":"精彩重播（最多7筆）","emptyH":"還沒有歷史紀錄。對戰結束後會自動儲存。","emptyB":"還沒有精彩重播。可從歷史或對戰結果畫面儲存。","play":"▶ 播放","toBest":"★ 存為精彩","inBest":"★ 已儲存","del":"刪除","delQ":"確定刪除？","full":"精彩重播已滿（7筆）。請先刪除不需要的重播。","savedOk":"已儲存到精彩重播","deleted":"已刪除","noDb":"此瀏覽器無法儲存重播","loadNg":"無法讀取重播","saveNg":"無法儲存重播","normal":"普通級","strong":"排名級","mission":"任務","pvp":"對人戰","tutorial":"教學","win":"勝","lose":"負","life":"生命值","back":"◀ 返回","menu":"前往選單","q":"🎬 要觀看重播嗎？","watch":"▶ 觀看重播","saveBest":"★ 儲存為精彩重播","saving":"正在儲存重播…","loading":"讀取中…","exit":"✕ 結束","ended":"重播結束","again":"↻ 再看一次","list":"重播列表","aPlay":"播放","aPause":"暫停","aSpeed":"速度","aSeek":"進度"},"ko":{"title":"리플레이","desc":"리플레이는 이 기기에 저장됩니다 (최근 3경기 자동 저장)","tabH":"기록 (최대 3개)","tabB":"베스트 플레이 (최대 7개)","emptyH":"아직 기록이 없습니다. 대전이 끝나면 자동으로 저장됩니다.","emptyB":"아직 베스트 플레이가 없습니다. 기록이나 결과 화면에서 저장할 수 있습니다.","play":"▶ 재생","toBest":"★ 베스트에 저장","inBest":"★ 저장됨","del":"삭제","delQ":"삭제할까요?","full":"베스트 플레이가 가득 찼습니다 (7개). 필요 없는 것을 먼저 삭제하세요.","savedOk":"베스트 플레이에 저장했습니다","deleted":"삭제했습니다","noDb":"이 브라우저에서는 리플레이를 저장할 수 없습니다","loadNg":"리플레이를 불러오지 못했습니다","saveNg":"리플레이를 저장하지 못했습니다","normal":"보통 레벨","strong":"랭커 레벨","mission":"미션","pvp":"대인전","tutorial":"튜토리얼","win":"승리","lose":"패배","life":"생명","back":"◀ 뒤로","menu":"메뉴로","q":"🎬 리플레이를 볼까요?","watch":"▶ 리플레이 보기","saveBest":"★ 베스트 플레이에 저장","saving":"리플레이 저장 중…","loading":"불러오는 중…","exit":"✕ 종료","ended":"리플레이 종료","again":"↻ 다시 보기","list":"리플레이 목록","aPlay":"재생","aPause":"일시정지","aSpeed":"속도","aSeek":"재생 위치"},"es":{"title":"Repetición","desc":"Las repeticiones se guardan en este dispositivo (se guardan solas las 3 últimas)","tabH":"Historial (máx. 3)","tabB":"Mejores jugadas (máx. 7)","emptyH":"Aún no hay historial. Las partidas se guardan solas al terminar.","emptyB":"Aún no hay mejores jugadas. Guárdalas desde el historial o la pantalla de resultados.","play":"▶ Ver","toBest":"★ Guardar","inBest":"★ Guardada","del":"Borrar","delQ":"¿Borrar?","full":"Mejores jugadas lleno (7). Borra una que ya no necesites.","savedOk":"Guardada en Mejores jugadas","deleted":"Borrada","noDb":"Este navegador no puede guardar repeticiones","loadNg":"No se pudo cargar la repetición","saveNg":"No se pudo guardar la repetición","normal":"Nivel normal","strong":"Nivel ranker","mission":"Misión","pvp":"JcJ","tutorial":"Tutorial","win":"Victoria","lose":"Derrota","life":"Vida","back":"◀ Atrás","menu":"Ir al menú","q":"🎬 ¿Ver la repetición?","watch":"▶ Ver repetición","saveBest":"★ Guardar como mejor jugada","saving":"Guardando repetición…","loading":"Cargando…","exit":"✕ Salir","ended":"Repetición terminada","again":"↻ Ver otra vez","list":"Lista de repeticiones","aPlay":"Reproducir","aPause":"Pausa","aSpeed":"Velocidad","aSeek":"Posición"},"pt":{"title":"Replay","desc":"Os replays ficam salvos neste aparelho (as 3 últimas partidas são guardadas sozinhas)","tabH":"Histórico (máx. 3)","tabB":"Melhores jogadas (máx. 7)","emptyH":"Ainda não há histórico. As partidas são salvas ao terminar.","emptyB":"Ainda não há melhores jogadas. Salve pelo histórico ou pela tela de resultado.","play":"▶ Ver","toBest":"★ Salvar","inBest":"★ Salvo","del":"Excluir","delQ":"Excluir?","full":"Melhores jogadas cheio (7). Exclua uma que não precisa mais.","savedOk":"Salvo em Melhores jogadas","deleted":"Excluído","noDb":"Este navegador não consegue salvar replays","loadNg":"Não foi possível carregar o replay","saveNg":"Não foi possível salvar o replay","normal":"Nível normal","strong":"Nível ranker","mission":"Missão","pvp":"JxJ","tutorial":"Tutorial","win":"Vitória","lose":"Derrota","life":"Vida","back":"◀ Voltar","menu":"Ir ao menu","q":"🎬 Ver o replay?","watch":"▶ Ver replay","saveBest":"★ Salvar como melhor jogada","saving":"Salvando replay…","loading":"Carregando…","exit":"✕ Sair","ended":"Replay terminado","again":"↻ Ver de novo","list":"Lista de replays","aPlay":"Reproduzir","aPause":"Pausar","aSpeed":"Velocidade","aSeek":"Posição"},"fr":{"title":"Replay","desc":"Les replays sont enregistrés sur cet appareil (les 3 derniers matchs sont gardés automatiquement)","tabH":"Historique (3 max)","tabB":"Meilleures parties (7 max)","emptyH":"Aucun historique. Les matchs sont enregistrés automatiquement à la fin.","emptyB":"Aucune meilleure partie. Enregistrez-en depuis l’historique ou l’écran de résultat.","play":"▶ Voir","toBest":"★ Garder","inBest":"★ Gardé","del":"Suppr.","delQ":"Supprimer ?","full":"Meilleures parties pleines (7). Supprimez-en une d’abord.","savedOk":"Ajouté aux meilleures parties","deleted":"Supprimé","noDb":"Ce navigateur ne peut pas enregistrer de replays","loadNg":"Impossible de charger le replay","saveNg":"Impossible d’enregistrer le replay","normal":"Niveau normal","strong":"Niveau classé","mission":"Mission","pvp":"JcJ","tutorial":"Tutoriel","win":"Victoire","lose":"Défaite","life":"Vie","back":"◀ Retour","menu":"Vers le menu","q":"🎬 Voir le replay ?","watch":"▶ Voir le replay","saveBest":"★ Garder en meilleure partie","saving":"Enregistrement…","loading":"Chargement…","exit":"✕ Quitter","ended":"Replay terminé","again":"↻ Revoir","list":"Liste des replays","aPlay":"Lecture","aPause":"Pause","aSpeed":"Vitesse","aSeek":"Position"},"de":{"title":"Replay","desc":"Replays werden auf diesem Gerät gespeichert (die letzten 3 Matches automatisch)","tabH":"Verlauf (max. 3)","tabB":"Bestleistungen (max. 7)","emptyH":"Noch kein Verlauf. Matches werden am Ende automatisch gespeichert.","emptyB":"Noch keine Bestleistungen. Speichere sie im Verlauf oder auf dem Ergebnisbildschirm.","play":"▶ Abspielen","toBest":"★ Behalten","inBest":"★ Gespeichert","del":"Löschen","delQ":"Löschen?","full":"Bestleistungen voll (7). Lösche zuerst eine, die du nicht mehr brauchst.","savedOk":"In Bestleistungen gespeichert","deleted":"Gelöscht","noDb":"Dieser Browser kann keine Replays speichern","loadNg":"Replay konnte nicht geladen werden","saveNg":"Replay konnte nicht gespeichert werden","normal":"Normales Level","strong":"Ranglisten-Level","mission":"Mission","pvp":"PvP","tutorial":"Tutorial","win":"Sieg","lose":"Niederlage","life":"Leben","back":"◀ Zurück","menu":"Zum Menü","q":"🎬 Replay ansehen?","watch":"▶ Replay ansehen","saveBest":"★ Als Bestleistung speichern","saving":"Replay wird gespeichert…","loading":"Wird geladen…","exit":"✕ Beenden","ended":"Replay beendet","again":"↻ Nochmal ansehen","list":"Replay-Liste","aPlay":"Abspielen","aPause":"Pause","aSpeed":"Tempo","aSeek":"Position"},"it":{"title":"Replay","desc":"I replay sono salvati su questo dispositivo (gli ultimi 3 match in automatico)","tabH":"Cronologia (max 3)","tabB":"Migliori giocate (max 7)","emptyH":"Nessuna cronologia. I match vengono salvati da soli alla fine.","emptyB":"Nessuna migliore giocata. Salvala dalla cronologia o dalla schermata del risultato.","play":"▶ Guarda","toBest":"★ Salva","inBest":"★ Salvato","del":"Elimina","delQ":"Eliminare?","full":"Migliori giocate piene (7). Eliminane una che non ti serve.","savedOk":"Salvato nelle migliori giocate","deleted":"Eliminato","noDb":"Questo browser non può salvare i replay","loadNg":"Impossibile caricare il replay","saveNg":"Impossibile salvare il replay","normal":"Livello normale","strong":"Livello ranker","mission":"Missione","pvp":"PvP","tutorial":"Tutorial","win":"Vittoria","lose":"Sconfitta","life":"Vita","back":"◀ Indietro","menu":"Vai al menu","q":"🎬 Guardare il replay?","watch":"▶ Guarda il replay","saveBest":"★ Salva come migliore","saving":"Salvataggio replay…","loading":"Caricamento…","exit":"✕ Esci","ended":"Replay finito","again":"↻ Guarda di nuovo","list":"Elenco replay","aPlay":"Riproduci","aPause":"Pausa","aSpeed":"Velocità","aSeek":"Posizione"},"ru":{"title":"Повтор","desc":"Повторы хранятся на этом устройстве (последние 3 матча сохраняются сами)","tabH":"История (до 3)","tabB":"Лучшие игры (до 7)","emptyH":"Истории пока нет. Матчи сохраняются автоматически после окончания.","emptyB":"Лучших игр пока нет. Сохраните из истории или с экрана результата.","play":"▶ Смотреть","toBest":"★ В лучшие","inBest":"★ Сохранено","del":"Удалить","delQ":"Удалить?","full":"Лучшие игры заполнены (7). Сначала удалите ненужную.","savedOk":"Сохранено в лучшие игры","deleted":"Удалено","noDb":"Этот браузер не может сохранять повторы","loadNg":"Не удалось загрузить повтор","saveNg":"Не удалось сохранить повтор","normal":"Обычный уровень","strong":"Уровень рейтинга","mission":"Миссия","pvp":"PvP","tutorial":"Обучение","win":"Победа","lose":"Поражение","life":"Жизнь","back":"◀ Назад","menu":"В меню","q":"🎬 Посмотреть повтор?","watch":"▶ Смотреть повтор","saveBest":"★ Сохранить в лучшие","saving":"Сохранение повтора…","loading":"Загрузка…","exit":"✕ Выход","ended":"Повтор окончен","again":"↻ Ещё раз","list":"Список повторов","aPlay":"Воспроизвести","aPause":"Пауза","aSpeed":"Скорость","aSeek":"Позиция"},"id":{"title":"Replay","desc":"Replay disimpan di perangkat ini (3 pertandingan terakhir tersimpan otomatis)","tabH":"Riwayat (maks. 3)","tabB":"Main Terbaik (maks. 7)","emptyH":"Belum ada riwayat. Pertandingan tersimpan otomatis saat selesai.","emptyB":"Belum ada Main Terbaik. Simpan dari Riwayat atau layar hasil.","play":"▶ Putar","toBest":"★ Simpan","inBest":"★ Tersimpan","del":"Hapus","delQ":"Hapus?","full":"Main Terbaik penuh (7). Hapus yang tidak diperlukan dulu.","savedOk":"Disimpan ke Main Terbaik","deleted":"Dihapus","noDb":"Browser ini tidak bisa menyimpan replay","loadNg":"Replay tidak bisa dimuat","saveNg":"Replay tidak bisa disimpan","normal":"Level Normal","strong":"Level Ranker","mission":"Misi","pvp":"PvP","tutorial":"Tutorial","win":"Menang","lose":"Kalah","life":"Nyawa","back":"◀ Kembali","menu":"Ke Menu","q":"🎬 Tonton replay?","watch":"▶ Tonton Replay","saveBest":"★ Simpan sebagai Main Terbaik","saving":"Menyimpan replay…","loading":"Memuat…","exit":"✕ Keluar","ended":"Replay selesai","again":"↻ Tonton Lagi","list":"Daftar Replay","aPlay":"Putar","aPause":"Jeda","aSpeed":"Kecepatan","aSeek":"Posisi"},"th":{"title":"รีเพลย์","desc":"รีเพลย์จะบันทึกไว้ในเครื่องนี้ (เก็บ 3 แมตช์ล่าสุดอัตโนมัติ)","tabH":"ประวัติ (สูงสุด 3)","tabB":"เพลย์ยอดเยี่ยม (สูงสุด 7)","emptyH":"ยังไม่มีประวัติ แมตช์จะถูกบันทึกอัตโนมัติเมื่อจบ","emptyB":"ยังไม่มีเพลย์ยอดเยี่ยม บันทึกได้จากประวัติหรือหน้าผลการแข่ง","play":"▶ เล่น","toBest":"★ เก็บไว้","inBest":"★ เก็บแล้ว","del":"ลบ","delQ":"ลบจริงไหม?","full":"เพลย์ยอดเยี่ยมเต็มแล้ว (7) ลบอันที่ไม่ต้องการก่อน","savedOk":"บันทึกเป็นเพลย์ยอดเยี่ยมแล้ว","deleted":"ลบแล้ว","noDb":"เบราว์เซอร์นี้บันทึกรีเพลย์ไม่ได้","loadNg":"โหลดรีเพลย์ไม่ได้","saveNg":"บันทึกรีเพลย์ไม่ได้","normal":"ระดับปกติ","strong":"ระดับแรงเกอร์","mission":"ภารกิจ","pvp":"ผู้เล่นปะทะผู้เล่น","tutorial":"สอนเกม","win":"ชนะ","lose":"แพ้","life":"ชีวิต","back":"◀ ย้อนกลับ","menu":"ไปเมนู","q":"🎬 ดูรีเพลย์ไหม?","watch":"▶ ดูรีเพลย์","saveBest":"★ เก็บเป็นเพลย์ยอดเยี่ยม","saving":"กำลังบันทึกรีเพลย์…","loading":"กำลังโหลด…","exit":"✕ ออก","ended":"รีเพลย์จบแล้ว","again":"↻ ดูอีกครั้ง","list":"รายการรีเพลย์","aPlay":"เล่น","aPause":"หยุดชั่วคราว","aSpeed":"ความเร็ว","aSeek":"ตำแหน่ง"},"vi":{"title":"Phát lại","desc":"Bản phát lại được lưu trên thiết bị này (tự lưu 3 trận gần nhất)","tabH":"Lịch sử (tối đa 3)","tabB":"Pha hay nhất (tối đa 7)","emptyH":"Chưa có lịch sử. Trận đấu sẽ tự lưu khi kết thúc.","emptyB":"Chưa có pha hay nhất. Lưu từ Lịch sử hoặc màn hình kết quả.","play":"▶ Xem","toBest":"★ Lưu","inBest":"★ Đã lưu","del":"Xóa","delQ":"Xóa nhé?","full":"Pha hay nhất đã đầy (7). Hãy xóa bớt trước.","savedOk":"Đã lưu vào Pha hay nhất","deleted":"Đã xóa","noDb":"Trình duyệt này không lưu được bản phát lại","loadNg":"Không tải được bản phát lại","saveNg":"Không lưu được bản phát lại","normal":"Cấp thường","strong":"Cấp xếp hạng","mission":"Nhiệm vụ","pvp":"PvP","tutorial":"Hướng dẫn","win":"Thắng","lose":"Thua","life":"Máu","back":"◀ Quay lại","menu":"Vào menu","q":"🎬 Xem lại trận đấu?","watch":"▶ Xem phát lại","saveBest":"★ Lưu làm pha hay nhất","saving":"Đang lưu…","loading":"Đang tải…","exit":"✕ Thoát","ended":"Đã phát xong","again":"↻ Xem lại","list":"Danh sách phát lại","aPlay":"Phát","aPause":"Tạm dừng","aSpeed":"Tốc độ","aSeek":"Vị trí"},"tr":{"title":"Tekrar","desc":"Tekrarlar bu cihazda saklanır (son 3 maç otomatik kaydedilir)","tabH":"Geçmiş (en fazla 3)","tabB":"En İyi Oyunlar (en fazla 7)","emptyH":"Henüz geçmiş yok. Maçlar bitince otomatik kaydedilir.","emptyB":"Henüz en iyi oyun yok. Geçmişten veya sonuç ekranından kaydedebilirsin.","play":"▶ İzle","toBest":"★ Kaydet","inBest":"★ Kaydedildi","del":"Sil","delQ":"Silinsin mi?","full":"En İyi Oyunlar dolu (7). Önce gerekmeyen birini sil.","savedOk":"En İyi Oyunlara kaydedildi","deleted":"Silindi","noDb":"Bu tarayıcı tekrarları kaydedemiyor","loadNg":"Tekrar yüklenemedi","saveNg":"Tekrar kaydedilemedi","normal":"Normal Seviye","strong":"Sıralama Seviyesi","mission":"Görev","pvp":"PvP","tutorial":"Eğitim","win":"Galibiyet","lose":"Mağlubiyet","life":"Can","back":"◀ Geri","menu":"Menüye","q":"🎬 Tekrarı izlemek ister misin?","watch":"▶ Tekrarı İzle","saveBest":"★ En İyi Oyun olarak kaydet","saving":"Tekrar kaydediliyor…","loading":"Yükleniyor…","exit":"✕ Çık","ended":"Tekrar bitti","again":"↻ Tekrar İzle","list":"Tekrar Listesi","aPlay":"Oynat","aPause":"Duraklat","aSpeed":"Hız","aSeek":"Konum"},"ar":{"title":"الإعادة","desc":"تُحفظ الإعادات على هذا الجهاز (تُحفظ آخر 3 مباريات تلقائيًا)","tabH":"السجل (حتى 3)","tabB":"أفضل اللعبات (حتى 7)","emptyH":"لا يوجد سجل بعد. تُحفظ المباريات تلقائيًا عند انتهائها.","emptyB":"لا توجد أفضل لعبات بعد. احفظها من السجل أو من شاشة النتيجة.","play":"▶ تشغيل","toBest":"★ حفظ","inBest":"★ محفوظ","del":"حذف","delQ":"تأكيد الحذف؟","full":"أفضل اللعبات ممتلئة (7). احذف واحدة لا تحتاجها أولًا.","savedOk":"تم الحفظ في أفضل اللعبات","deleted":"تم الحذف","noDb":"لا يمكن حفظ الإعادات في هذا المتصفح","loadNg":"تعذّر تحميل الإعادة","saveNg":"تعذّر حفظ الإعادة","normal":"مستوى عادي","strong":"مستوى المصنَّفين","mission":"مهمة","pvp":"لاعب ضد لاعب","tutorial":"شرح","win":"فوز","lose":"خسارة","life":"الحياة","back":"◀ رجوع","menu":"الذهاب إلى القائمة","q":"🎬 هل تريد مشاهدة الإعادة؟","watch":"▶ شاهد الإعادة","saveBest":"★ احفظ كأفضل لعبة","saving":"جارٍ حفظ الإعادة…","loading":"جارٍ التحميل…","exit":"✕ خروج","ended":"انتهت الإعادة","again":"↻ شاهد مرة أخرى","list":"قائمة الإعادات","aPlay":"تشغيل","aPause":"إيقاف مؤقت","aSpeed":"السرعة","aSeek":"الموضع"},"hi":{"title":"रीप्ले","desc":"रीप्ले इसी डिवाइस में सेव होते हैं (आख़िरी 3 मैच अपने‑आप सेव)","tabH":"इतिहास (अधिकतम 3)","tabB":"बेस्ट प्ले (अधिकतम 7)","emptyH":"अभी कोई इतिहास नहीं। मैच खत्म होने पर अपने‑आप सेव होता है।","emptyB":"अभी कोई बेस्ट प्ले नहीं। इतिहास या नतीजे की स्क्रीन से सेव करें।","play":"▶ चलाएँ","toBest":"★ सेव करें","inBest":"★ सेव हुआ","del":"हटाएँ","delQ":"हटाएँ?","full":"बेस्ट प्ले भर गए (7)। पहले कोई अनचाहा हटाएँ।","savedOk":"बेस्ट प्ले में सेव हुआ","deleted":"हटा दिया","noDb":"इस ब्राउज़र में रीप्ले सेव नहीं हो सकते","loadNg":"रीप्ले लोड नहीं हो सका","saveNg":"रीप्ले सेव नहीं हो सका","normal":"सामान्य स्तर","strong":"रैंकर स्तर","mission":"मिशन","pvp":"PvP","tutorial":"ट्यूटोरियल","win":"जीत","lose":"हार","life":"जीवन","back":"◀ वापस","menu":"मेन्यू में","q":"🎬 रीप्ले देखें?","watch":"▶ रीप्ले देखें","saveBest":"★ बेस्ट प्ले में सेव करें","saving":"रीप्ले सेव हो रहा है…","loading":"लोड हो रहा है…","exit":"✕ बाहर","ended":"रीप्ले खत्म","again":"↻ फिर देखें","list":"रीप्ले सूची","aPlay":"चलाएँ","aPause":"रोकें","aSpeed":"गति","aSeek":"स्थिति"}};
function lang() { try { const l = (window.NKI18N && window.NKI18N.lang) || document.documentElement.lang || 'ja'; return T[l] ? l : (T[String(l).split('-')[0]] ? String(l).split('-')[0] : 'en'); } catch (_) { return 'ja'; } }
export function tr(k) { const L = T[lang()] || T.ja; return L[k] || T.en[k] || T.ja[k] || k; }

/* ---------------- delta codec ---------------- */
const DEL = '\u0001';
const KEY_EVERY = 150; // full keyframe every ~5 s (seek)
/** Property names the game logic uses but the draw path (render.js + attack_items.js + counter.js + nk-pc.js and the
 *  entity helpers they call) never reads — generated from the sources at build time; skipping them halves the size
 *  without changing a single drawn pixel. Anything not listed is recorded. */
const DROP = new Set(["AIM_SPAN", "AIM_W", "ATK", "AWAY_WOB", "AWAY_WOB_T", "BACK_SPD", "CAP", "CHASE", "CHASE_SLOW", "CHASE_SPD", "COM_COVER_CLASSES", "DRIFT_W", "EMERGE_S", "FIRST", "FOLLOW", "GAP", "GROUP", "GUARD_W", "HEAD_OFF", "IN_LAG", "IN_SPD", "LINKS", "LMAX", "LMIN", "MAX_OUT", "MIN", "O", "OUT_SPD", "RED", "RET_NEAR", "RET_SPD", "SHOTS", "SHOT_GAP", "SHOT_SPD", "SHOT_STAGGER", "SHOT_T0", "SHOT_TELL", "SIZE", "SLOT_S", "STARTER_DECK", "TELL", "TURN", "TURN_T", "TURN_X", "TURN_Y", "WAIT", "_A", "_Aw", "_Lc", "__aiOverride", "__comDbg", "__nkVisitBattle", "__nkVisitBattleEnd", "__nkVisitUi", "__shootingMatchSec", "__stbGoMenu", "__stbMissionRetry", "__stbMissionSelect", "__stbRankHello", "__stbScreen", "__stbShowVsMedals", "_applyTutorialStatus", "_armFire", "_arrow", "_assist", "_assistT", "_atkI", "_atkIdx", "_atkQ", "_awayT", "_ax", "_ay", "_bandH", "_battleCounted", "_battleResultCounted", "_bodyNz", "_bodyNzE", "_bossAcc", "_bot", "_bt", "_bubDone", "_bubPend", "_burstA", "_burstN", "_burstT", "_cdShown", "_celebrate", "_chainDone", "_chainKill", "_chainMsgSrc", "_chainSrc", "_chainTotal", "_comCoreSeenT", "_comDeck", "_comDeckCursor", "_comDeckInfo", "_comProf", "_comRank", "_comRankChange", "_coreAt", "_coreBreak", "_coreHeld", "_coreMsg", "_coreNz", "_coreTgt", "_coreTipShown", "_coreTrackY", "_credit", "_cv", "_dashWall", "_deckCursor", "_destroyed", "_detached", "_directHeldSince", "_distE", "_distT", "_diving", "_droneDrops", "_dwN", "_dwRows", "_dwT", "_dy", "_eclAt", "_eclT", "_edge", "_endInfo", "_entryX", "_escV", "_extra", "_fcd", "_ffAt", "_firstBonus", "_firstRunOnly", "_fit", "_fitSoon", "_fitT", "_forceIdx", "_forceTutorial", "_fullMsgT", "_gOx", "_gOy", "_gotHello", "_gotT", "_guardCd", "_guardT", "_hbIv", "_hc", "_hcT", "_heldT", "_helloReplied", "_holding", "_homingShotN", "_hpC", "_hpPct", "_hy", "_initBot", "_itemUseAt", "_jph", "_juke", "_keySteer", "_keys", "_ko", "_koEl", "_lapse", "_laserOffs", "_laserSpd", "_laserTele", "_lastComDeck", "_lastRx", "_lastTs", "_lcx", "_lcy", "_loopA", "_midD", "_midK", "_mission", "_missionAssist", "_missionRes", "_mount", "_mrun", "_nz", "_on", "_onKeyBlur", "_onKeyDown", "_onKeyUp", "_onPageHide", "_onPointerDown", "_onPointerMove", "_onPointerUp", "_onResize", "_onTouchEnd", "_onTouchMove", "_onTouchStart", "_oppShown", "_pFloor", "_pHurt", "_parade", "_paradeList", "_paradeTick", "_peel", "_peerGone", "_pendingFx", "_ph", "_pi", "_pivWind", "_pk", "_place", "_planAcc", "_playerDeck", "_pm", "_portalGo", "_powerFromItem", "_pt", "_ptReward", "_quietDeath", "_raf", "_ramBlockX", "_ramHit", "_ramHitCd", "_ramKnockDur", "_ramKnockDx", "_ramKnockDy", "_ramKnockT", "_ramShakeT", "_ramStop", "_ramSurge", "_ramVx", "_rec", "_recordP", "_render", "_rgCd", "_rgNext", "_rgT", "_rgTele", "_ringA", "_rk", "_rs", "_rvC", "_s", "_sTo", "_sa", "_saAp", "_sawAim", "_sdAcc", "_sdBotHp", "_sdDecided", "_sdReported", "_sdSelfHp", "_seen", "_seenB", "_seenT", "_setStep", "_sk", "_skip", "_snipeOff", "_snipeT", "_snkSafe", "_so", "_soBlink", "_soCd", "_soNext", "_soOut", "_soP", "_soShots", "_soStay", "_soT", "_soTick", "_soWarn", "_sp", "_spA", "_spawnAcc", "_sq", "_sqGuard", "_sqHome", "_sqI", "_sqN", "_sqReg", "_sqShots", "_statsApplied", "_swDir", "_swT", "_syncAcc", "_target", "_tele", "_text", "_tight", "_timerShown", "_timerSyncAcc", "_tutorialMatch", "_vx", "_vy", "_waveI", "_waveOff", "_wob", "abort", "accT", "ack", "activatePower", "advanceTutorial", "ai", "ai_core", "aimNoise", "aimNoiseAmp", "alignT", "alignW", "allowPtDecrease", "animationDelay", "animationDuration", "append", "applyKoHp", "applyPlayerDamage", "arr", "arriveDelay", "artillery_platform", "asin", "assault_transport", "assistLog", "assistN", "atk", "atkMul", "attn", "avoid", "balanced", "battlePt", "battlecruiser", "battlecruiser_b", "beginMatch", "bigorb", "bindInput", "bindKeyboard", "bio_cruiser", "blurb", "botExField", "cage", "carrier_hive", "cb", "central_core_defender", "cfg", "chainIdx", "changedTouches", "circle8", "clearKoFx", "cleared", "click", "clientX", "clientY", "cloak", "clr", "coinGain", "coinGold", "coinMult", "coinPtMult", "colony_ship", "colossal_hive_ship", "comAiForLevel", "comDeck", "comDeckStatusText", "comDifficulty", "comLevel", "comProfile", "combat_walker", "command_carrier", "commitW", "common", "concat", "contains", "coreAlignW", "coreFear", "coreLag", "coreNoise", "coreNotice", "corePri", "corePull", "coreSnipe", "coreTip", "coreTol", "cost", "credits", "cruiser_class", "cruiser_gun", "cssText", "d0", "d1", "dataset", "deck", "def", "desc", "destroy", "destroyer_class", "difficulty", "distract", "dly", "dodgeDir", "doneAgain", "draggingShip", "dreadnought_c1", "dreadnought_c3", "drone_carrier", "drone_swarm_node_variant", "dropMul", "durationMs", "dvis", "edgeW", "emit", "emp_disruptor", "endMessage", "endOverlay", "endTimedPower", "ended", "endedAt", "engineer_bot", "epic", "everHit", "exField", "exitV", "exp", "explode", "fail", "fan5", "fdx", "fdy", "fi", "fieldFlash", "findIndex", "finishKoSequence", "finishTutorial", "fireCd", "fleet_carrier", "fleet_support_ship", "flock", "focus", "fontSize", "freq", "fromEntries", "fxCount", "fxShown", "gain", "getItem", "glide", "globalThis", "goal", "gorgon_mech", "guestHp", "gunship", "gv", "hand", "handOffDirectShot", "handleTutorialTap", "heavy_dreadnought", "heavy_gunner", "heavy_mech", "heavy_sentinel_ship", "hidePeerGone", "holdMax", "holdOnly", "home", "homeMax", "homeT", "hop", "hops", "hostHp", "howto", "hpAtEnd", "hpGhostHold", "hud", "humanPanic", "hw", "hy", "hyper_dreadnought", "identifier", "idleUse", "improved", "innerHTML", "insertBefore", "intro", "introAgain", "ionregon", "isHost", "isOnline", "isRamInvincible", "isTrusted", "isTutorialDone", "itemErr", "itemReact", "iv", "jit", "juke", "k2", "keyboardDir", "killed", "kills", "kindsFromDeck", "known", "koDomBurst", "koExplode", "koTargetPos", "lag", "lapseChance", "lastDodgeDir", "lazySend", "lbl", "lead", "legendary", "light_cruiser", "lingerT", "lockKey", "lofW", "log", "longlaser", "loopDir", "loopDur", "loopX", "lose", "lunge", "markSentEnemy", "markTutorialDone", "matchLeft", "maxSpeed", "maxSpeedDodge", "maxWidth", "maybeStartTutorial", "mc", "me", "megamech_alpha", "mem", "message", "meta", "mfx", "milestone", "minHpPct", "minWidth", "mini_hinobunni", "missile_cruiser", "missile_destroyer", "missionClear", "mjs", "mk3_interceptor", "mobile_fortress", "mobile_planet_killer", "mode", "moveVel", "moveVelX", "mp4", "mr", "mult", "mvT", "nameEn", "nextItemLabel", "nextSmall", "nick", "noDrop", "noFire", "noFireLeave", "noWeapons", "noise", "note", "noteBattlePress", "oa", "ocx", "ocy", "offs0", "offsetWidth", "ok", "onCoreBreak", "onCoreHit", "onDirectHitBot", "onDirectHitPlayer", "onKill", "onNet", "onSnakeHead", "oppHpNow", "oppWin", "orbMiss", "orbNotice", "orbit", "orbital_blaster", "orbital_cannon", "orbital_defense", "ot", "ou", "overcommit", "owned", "ownedSet", "padStart", "panicChance", "parentNode", "parse", "passShots", "passive", "patrol", "peerGone", "pendulum", "pickDz", "pickR", "pickSafe", "pickW", "pid", "pierce", "placeSentEnemy", "plan", "planet_eater", "planetary_defense_array", "planetary_siege_engine", "playerScore", "pointerDown", "pointerId", "pointerType", "pointerX", "pointerY", "pool", "portalFade", "pos", "power", "powerCd", "prefW", "prefX", "preferredX", "preferredY", "prev", "preventDefault", "price", "ptMile", "ptMult", "ptrX", "ptrY", "pushIncomingDirectShot", "pvx", "pvy", "querySelectorAll", "rail", "railgun_tank", "rainMeteors", "rapid_fire_mech", "rare", "rarity", "react", "reactDelay", "reactThreshold", "reason", "rebuildComDeck", "rec", "rec2", "recBelow", "recBest", "recImpact", "recLand", "recTick", "recorded", "rel", "relX", "relY", "remainingHp", "remove", "removeEventListener", "renderCountdown", "renderMatchTimer", "repeat", "replan", "resetLocal", "resolve", "retreat", "reverse", "reward", "rp", "satT", "saveReplay", "sea_patrol", "security_eye", "security_fly", "selfWin", "sendLabelForKinds", "sendToOpponent", "seq", "server", "setItem", "setStatus", "shakeAt", "shaken", "shape", "shapes", "shieldT", "shield_frigate", "shipPointerId", "shoot", "shootT", "showEndCelebration", "showItemBanner", "showRecordFx", "siege_destroyer", "siege_fortress", "siege_mech", "sign", "silent", "skipTutorial", "smart", "smartP", "snakeSafety", "sort", "spCd", "spNow", "spawnAcc", "speed", "speedBase", "speedRand", "spiralin", "splice", "spread3", "ss", "sspd", "standR", "standW", "startKoSequence", "startSuddenDeath", "starter", "statusBar", "stepT", "stopLoop", "stopPropagation", "stopgo", "strafe", "strike_fighter", "strike_fighter_b", "stringify", "suddenDeath", "super_battle_mech", "super_carrier", "super_dreadnought", "supreme_command_center", "surge", "surgeAmp", "surgeFreq", "surgePhase", "swappedFrom", "sweepT", "sweepV", "swoop", "swooper", "syncAcc", "syncOut", "targetY", "tele", "textAt", "textShown", "tg0", "tgt", "tgx", "tgy", "think", "thinkAcc", "tickKo", "tickMatchTimer", "tickRamForm", "tickSuddenDeath", "tickTutorial", "timeUp", "titan_carrier", "titan_fortress", "titan_mech", "toggle", "tpl", "tracking_sentry", "triggerRamShake", "trilaser", "tryUsePower", "twinlaser", "ui", "unbindInput", "unbindKeyboard", "uncommon", "unknown", "updateBot", "useBot", "values", "vic", "wa", "wait", "walker", "wall", "wallW", "wallhug", "wanderW", "warpHp", "warpMax", "warpX0", "wave_basic", "wave_boss", "wave_elite", "wave_swarm", "waves", "weave", "wf", "win", "wo", "year", "youWin", "zIndex", "zeroOpp", "zeroSelf", "zf", "zigzag"]);
function isPlain(o) { if (!o || typeof o !== 'object' || Array.isArray(o)) return false; const p = Object.getPrototypeOf(o); return p === Object.prototype || p === null; }
function isList(v) { if (!Array.isArray(v) || !v.length) return false; for (let i = 0; i < v.length; i++) if (!isPlain(v[i])) return false; return true; }
function rnd(v) {
  if (Number.isInteger(v)) return v;
  if (v !== v) return 0; if (v === Infinity) return 1e9; if (v === -Infinity) return -1e9;
  const a = Math.abs(v);
  return a < 2 ? Math.round(v * 1e4) / 1e4 : a < 100 ? Math.round(v * 100) / 100 : Math.round(v * 10) / 10; // 0–1 ratios (ship y) keep 4 digits
}
function cmpOf(cv) { if (cv === null || typeof cv !== 'object') return typeof cv === 'string' ? 'S' + cv : cv; return 'J' + JSON.stringify(cv); }
const ROOTS = [['s', 'id'], ['b', 'id'], ['r', 'pos'], ['x', 'id']];

class Enc {
  constructor() { this.ids = new WeakMap(); this.nid = 1; this.n = 0; this.cur = new Map(); this.seen = new Set(); this.reset(); }
  reset() { this.pE = new Map(); this.pV = new Map(); this.pL = new Map(); this.pK = new Map(); this.live = new Set(); this.nullRoots = new Set(); }
  clone(v, d) {
    if (v === null) return null;
    const t = typeof v;
    if (t === 'number') return rnd(v);
    if (t === 'string' || t === 'boolean') return v;
    if (t !== 'object') return undefined;
    if (d > 0 && this.cur.has(v)) return { $r: this.cur.get(v) };
    if (d > 7 || this.seen.has(v)) return undefined;
    if (Array.isArray(v)) {
      this.seen.add(v);
      const a = new Array(v.length);
      for (let i = 0; i < v.length; i++) { const x = this.clone(v[i], d + 1); a[i] = x === undefined ? null : x; }
      this.seen.delete(v);
      return a;
    }
    if (!isPlain(v)) return undefined;
    this.seen.add(v);
    const o = {};
    for (const k of Object.keys(v)) { if (this.drop && DROP.has(k)) continue; const x = this.clone(v[k], d + 1); if (x !== undefined) o[k] = x; }
    this.seen.delete(v);
    return o;
  }
  entity(id, o) {
    let prev = this.pE.get(id);
    if (!prev) { prev = new Map(); this.pE.set(id, prev); }
    let out = null;
    const now = this._ks || (this._ks = new Set()); now.clear();
    for (const k of Object.keys(o)) {
      if (DROP.has(k)) continue;
      const cv = this.clone(o[k], 1);
      if (cv === undefined) continue;
      now.add(k);
      const c = cmpOf(cv);
      if (!prev.has(k) || prev.get(k) !== c) { prev.set(k, c); (out || (out = {}))[k] = cv; }
    }
    for (const k of prev.keys()) if (!now.has(k)) { prev.delete(k); (out || (out = {}))[k] = DEL; }
    return out;
  }
  container(root, obj, mode, F) {
    const pre = root + '|';
    const nowK = new Set();
    this.drop = root !== 'x';
    for (const k of Object.keys(obj)) {
      if (root === 's' && k === 'botSnap') continue;
      if (this.drop && DROP.has(k)) continue;
      const v = obj[k], path = pre + k;
      if (isList(v)) {
        nowK.add(k);
        const ids = new Array(v.length);
        for (let i = 0; i < v.length; i++) {
          const o = v[i];
          const id = mode === 'id' ? this.cur.get(o) : root + k + '#' + i;
          ids[i] = id;
          if (this.liveNow.has(id)) continue; // same object listed twice this frame
          this.liveNow.add(id);
          const d = this.entity(id, o);
          if (d) (F.E || (F.E = {}))[id] = d;
        }
        const sig = ids.join(',');
        if (this.pL.get(path) !== sig) { this.pL.set(path, sig); (F.L || (F.L = {}))[path] = ids; }
        this.pV.delete(path);
      } else {
        const cv = this.clone(v, 1);
        if (cv === undefined) continue;
        nowK.add(k);
        const c = cmpOf(cv);
        if (!this.pV.has(path) || this.pV.get(path) !== c) { this.pV.set(path, c); (F.V || (F.V = {}))[path] = cv; }
        this.pL.delete(path);
      }
    }
    const pk = this.pK.get(root);
    if (pk) for (const k of pk) if (!nowK.has(k)) { (F.V || (F.V = {}))[pre + k] = DEL; this.pV.delete(pre + k); this.pL.delete(pre + k); }
    this.pK.set(root, nowK);
  }
  dropRoot(root) {
    const pre = root + '|';
    this.pK.delete(root);
    for (const m of [this.pV, this.pL]) for (const k of [...m.keys()]) if (k.startsWith(pre)) m.delete(k);
  }
  frame(roots) {
    const key = this.n % KEY_EVERY === 0;
    if (key) this.reset();
    const F = {};
    this.cur = new Map();
    for (const [root, mode] of ROOTS) {
      if (mode !== 'id' || root === 'x') continue;
      const o = roots[root];
      if (!o) continue;
      for (const k of Object.keys(o)) {
        if (root === 's' && k === 'botSnap') continue;
        const v = o[k];
        if (!isList(v)) continue;
        for (const e of v) if (!this.cur.has(e)) { let id = this.ids.get(e); if (!id) { id = this.nid++; this.ids.set(e, id); } this.cur.set(e, id); }
      }
    }
    this.liveNow = new Set();
    for (const [root, mode] of ROOTS) {
      const o = roots[root];
      if (!o) {
        if (!this.nullRoots.has(root)) { this.nullRoots.add(root); (F.N || (F.N = [])).push(root); this.dropRoot(root); }
        continue;
      }
      this.nullRoots.delete(root);
      this.container(root, o, mode, F);
    }
    for (const id of this.live) if (!this.liveNow.has(id)) { (F.D || (F.D = [])).push(id); this.pE.delete(id); }
    this.live = this.liveNow;
    this.cur = new Map();
    this.n++;
    return { key, F };
  }
}

class Dec {
  constructor() { this.reset(); }
  reset() { this.o = new Map(); this.R = { s: {}, b: null, r: null, x: {} }; }
  rv(v) {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map((x) => this.rv(x));
    if (v.$r !== undefined) { let only = true; for (const k in v) if (k !== '$r') { only = false; break; } if (only) return this.o.get(String(v.$r)) || null; }
    const o = {};
    for (const k in v) o[k] = this.rv(v[k]);
    return o;
  }
  root(r) { return this.R[r] || (this.R[r] = {}); }
  apply(F, key) {
    if (key) this.reset();
    if (F.E) {
      for (const id in F.E) if (!this.o.has(id)) this.o.set(id, {});
      for (const id in F.E) { const o = this.o.get(id), d = F.E[id]; for (const k in d) { const v = d[k]; if (v === DEL) delete o[k]; else o[k] = this.rv(v); } }
    }
    if (F.L) for (const p in F.L) { const i = p.indexOf('|'); this.root(p.slice(0, i))[p.slice(i + 1)] = F.L[p].map((id) => this.o.get(String(id)) || {}); }
    if (F.V) for (const p in F.V) { const i = p.indexOf('|'), R = this.root(p.slice(0, i)), k = p.slice(i + 1), v = F.V[p]; if (v === DEL) delete R[k]; else R[k] = this.rv(v); }
    if (F.N) for (const r of F.N) this.R[r] = (r === 's' || r === 'x') ? {} : null;
    if (F.D) for (const id of F.D) this.o.delete(String(id));
  }
}

/* ---------------- storage (IndexedDB: meta + data stores) ---------------- */
const DB_NAME = 'stb-replay', DB_VER = 1;
export const HIST_MAX = 3, BEST_MAX = 7;
let _dbp = null;
function db() {
  if (_dbp) return _dbp;
  _dbp = new Promise((res, rej) => {
    let r;
    try { if (typeof indexedDB === 'undefined' || !indexedDB) throw new Error('no indexedDB'); r = indexedDB.open(DB_NAME, DB_VER); } catch (e) { rej(e); return; }
    r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'id' }); if (!d.objectStoreNames.contains('data')) d.createObjectStore('data'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error || new Error('idb open failed'));
    r.onblocked = () => rej(new Error('idb blocked'));
  });
  _dbp.catch(() => { _dbp = null; });
  return _dbp;
}
function run(stores, mode, body) {
  return db().then((d) => new Promise((res, rej) => {
    let t;
    try { t = d.transaction(stores, mode); } catch (e) { rej(e); return; }
    const box = {};
    t.oncomplete = () => res(box.v);
    t.onerror = () => rej(t.error || new Error('idb error'));
    t.onabort = () => rej(t.error || new Error('idb abort'));
    try { body(t, box); } catch (e) { try { t.abort(); } catch (_) {} rej(e); }
  }));
}
const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const Store = {
  list() { return run(['meta'], 'readonly', (t, box) => { const q = t.objectStore('meta').getAll(); q.onsuccess = () => { box.v = (q.result || []).sort((a, b) => (b.at || 0) - (a.at || 0)); }; }); },
  getData(id) { return run(['data'], 'readonly', (t, box) => { const q = t.objectStore('data').get(id); q.onsuccess = () => { box.v = q.result; }; }); },
  getMeta(id) { return run(['meta'], 'readonly', (t, box) => { const q = t.objectStore('meta').get(id); q.onsuccess = () => { box.v = q.result; }; }); },
  remove(id) { return run(['meta', 'data'], 'readwrite', (t) => { t.objectStore('meta').delete(id); t.objectStore('data').delete(id); }); },
  async addHistory(meta, data) {
    const id = newId('h');
    await run(['meta', 'data'], 'readwrite', (t) => { t.objectStore('data').put(data, id); t.objectStore('meta').put({ ...meta, id, kind: 'hist' }); });
    const all = await Store.list();
    const hist = all.filter((m) => m.kind === 'hist');
    for (const m of hist.slice(HIST_MAX)) { try { await Store.remove(m.id); } catch (_) {} }
    return id;
  },
  async saveBest(id) {
    const all = await Store.list();
    const best = all.filter((m) => m.kind === 'best');
    const dup = best.find((m) => m.src === id);
    if (dup) return { id: dup.id, dup: true };
    if (best.length >= BEST_MAX) { const e = new Error('full'); e.code = 'full'; throw e; }
    const meta = all.find((m) => m.id === id);
    if (!meta) throw new Error('missing');
    const data = await Store.getData(id);
    if (data == null) throw new Error('missing data');
    const nid = newId('b');
    await run(['meta', 'data'], 'readwrite', (t) => { t.objectStore('data').put(data, nid); t.objectStore('meta').put({ ...meta, id: nid, kind: 'best', src: id, savedAt: Date.now() }); });
    return { id: nid, dup: false };
  },
};

/* ---------------- recorder (used by Game) ---------------- */
const HAS_GZ = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
const SAMPLE_MS = HAS_GZ ? 31 : 64; // ~30 fps (15 fps without native gzip)
const MAX_FRAMES = 30 * 60 * 12; // 12 min hard cap
const MAX_RAW = HAS_GZ ? 200e6 : 40e6;

export class ReplayRecorder {
  static create(game) { try { if (typeof indexedDB === 'undefined' || !indexedDB) return null; return new ReplayRecorder(game); } catch (_) { return null; } }
  constructor(game) {
    this.g = game; this.enc = new Enc(); this.t0 = null; this.lastT = -1e9; this.n = 0; this.raw = 0;
    this.stopped = false; this.trunc = false; this.done = null; this.chunks = []; this.lines = []; this.gz = false;
    if (HAS_GZ) {
      try {
        const cs = new CompressionStream('gzip');
        this.w = cs.writable.getWriter();
        const rd = cs.readable.getReader();
        this.pump = (async () => { for (;;) { const { value, done } = await rd.read(); if (done) break; this.chunks.push(value); } })().catch(() => {});
        this.te = new TextEncoder();
        this.gz = true;
      } catch (_) { this.gz = false; }
    }
  }
  /** Call once per rendered frame, right after renderFrame(). Samples ~30 fps. Never throws into the game loop. */
  frame(force = false) {
    if (this.stopped) return;
    const g = this.g;
    if (!g || !g.state || !g.state.player || !g.L) return;
    if (this.t0 == null && g.waiting) return; // start with the match itself
    const now = performance.now();
    if (!force && now - this.lastT < SAMPLE_MS) return;
    if (this.n >= MAX_FRAMES || this.raw > MAX_RAW) { this.trunc = true; this.stopped = true; return; }
    if (this.t0 == null) this.t0 = now;
    this.lastT = now;
    const K = g._ko;
    const cv = g.ctx && g.ctx.canvas;
    const x = {
      w: !!g.waiting,
      L: g.L,
      tm: g._timerShown || 'off',
      tl: Number.isFinite(g.matchLeft) ? Math.ceil(g.matchLeft) : 0,
      cd: g._cdShown == null ? null : g._cdShown,
      ko: K ? { won: !!K.won, tu: !!K.timeUp, rs: K.reason || '', tx: !!K.textShown, sk: !!(cv && cv.classList.contains('ko-shake')), d: Math.max(0.8, (K.dur || 3) - (K.textAt || 0)) } : null,
    };
    const { key, F } = this.enc.frame({ s: g.state, b: g.state.botSnap || null, r: g.remoteSnap || null, x });
    const line = Math.round(now - this.t0) + (key ? 'K' : '') + '\t' + JSON.stringify(F);
    this.raw += line.length + 1;
    this.n++;
    if (this.gz) { this.w.write(this.te.encode(line + '\n')).catch(() => {}); }
    else this.lines.push(line);
  }
  /** Match completed: store as newest history entry (keeps the latest 3). Resolves to the saved id. */
  finish(meta) {
    if (this.done) return this.done;
    try { this.frame(true); } catch (_) {}
    this.stopped = true;
    this.done = (async () => {
      if (!this.n) throw new Error('empty replay');
      let data, enc;
      if (this.gz) { await this.w.close(); await this.pump; data = await new Blob(this.chunks).arrayBuffer(); enc = 'gzip'; }
      else { data = this.lines.join('\n'); enc = 'raw'; }
      this.chunks = []; this.lines = [];
      const m = { ...meta, at: Date.now(), frames: this.n, durMs: Math.max(0, Math.round(this.lastT - this.t0)), p0: this.t0, enc, bytes: enc === 'gzip' ? data.byteLength : data.length, raw: this.raw, v: 1, trunc: this.trunc };
      return Store.addHistory(m, data);
    })();
    this.done.catch(() => {});
    return this.done;
  }
  abort() {
    this.stopped = true;
    if (this.gz && this.w && !this.done) { try { this.w.abort(); } catch (_) {} }
    this.chunks = []; this.lines = [];
  }
}

/* ---------------- shared UI helpers ---------------- */
const pad = (n) => String(n).padStart(2, '0');
function fmtDate(ms) { const d = new Date(ms); return d.getFullYear() + '/' + pad(d.getMonth() + 1) + '/' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function fmtDur(sec) { sec = Math.max(0, Math.round(sec || 0)); return Math.floor(sec / 60) + ':' + pad(sec % 60); }
function modeLabel(m) { if (!m) return ''; if (m.mode === 'mission') return tr('mission') + (m.mission ? ' ' + m.mission : ''); return tr(m.mode === 'strong' ? 'strong' : m.mode === 'pvp' ? 'pvp' : m.mode === 'tutorial' ? 'tutorial' : 'normal'); }
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function btn(cls, text, onClick) { const b = el('button', cls, text); b.type = 'button'; if (onClick) b.addEventListener('click', onClick); return b; }
/** shrink text until it fits its box (long translations, small phones) */
function fitText(e, min = 0.6) {
  if (!e || !e.isConnected) return;
  e.style.fontSize = '';
  const base = parseFloat(getComputedStyle(e).fontSize) || 14;
  let f = base;
  for (let i = 0; i < 12 && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) && f > base * min; i++) { f *= 0.92; e.style.fontSize = f.toFixed(1) + 'px'; }
}
function fitAll(root) { root.querySelectorAll('[data-rp-fit]').forEach((e) => fitText(e)); }

const CSS = `
#screen-replay.active{display:flex;flex-direction:column;background:#1a0a08}
html.nk-pc #app:has(#screen-replay.active){max-width:min(100vw,max(480px,62.5vh))}
@supports (height:100dvh){html.nk-pc #app:has(#screen-replay.active){max-width:min(100vw,max(480px,62.5dvh))}}
.rp-stage{position:relative;flex:1 1 auto;min-height:0;display:flex;align-items:center;justify-content:center;overflow:hidden}
.rp-fit{position:relative;flex:0 0 auto}
.rp-canvas{display:block;width:100%;height:100%}
.rp-canvas.ko-shake{animation:koShake 0.6s ease-out 2}
.rp-ov{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.rp-head{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:calc(5px + env(safe-area-inset-top)) 8px 5px;background:linear-gradient(180deg,#2a0d10,#1a0a08);border-bottom:1px solid rgba(255,120,120,.35);min-height:34px;box-sizing:border-box}
.rp-badge{flex:0 0 auto;display:flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;background:rgba(200,20,30,.88);border:1.5px solid #ffd2d2;color:#fff;font:900 12px/1.1 system-ui,sans-serif;letter-spacing:.12em;box-shadow:0 0 10px rgba(255,40,60,.6);pointer-events:none}
.rp-badge i{width:8px;height:8px;border-radius:50%;background:#fff;animation:rpBlink 1s steps(2,start) infinite}
@keyframes rpBlink{to{visibility:hidden}}
.rp-info{flex:0 1 auto;min-width:0;padding:2px 8px;border-radius:8px;background:rgba(0,0,0,.45);color:#ffe9b0;font:700 12px/1.25 system-ui,sans-serif;text-align:right;white-space:normal;overflow-wrap:anywhere;pointer-events:none}
.rp-bar{flex:0 0 auto;display:flex;align-items:center;gap:6px;padding:6px 8px calc(6px + env(safe-area-inset-bottom));background:linear-gradient(180deg,#1b1430,#0d0a18);border-top:1.5px solid rgba(160,170,255,.45);min-height:50px}
.rp-bar button{appearance:none;flex:0 0 auto;min-width:44px;height:38px;padding:0 10px;border-radius:10px;border:1.5px solid rgba(255,255,255,.7);background:rgba(60,70,140,.6);color:#fff;font:800 15px/1 system-ui,sans-serif;cursor:pointer;white-space:nowrap}
.rp-bar button:active{background:rgba(100,110,200,.8)}
.rp-bar .rp-exit{background:rgba(150,40,40,.7);font-size:13px;max-width:92px;overflow:hidden;text-overflow:clip}
.rp-seek{flex:1 1 auto;min-width:40px;accent-color:#ffcf4a;height:28px}
.rp-time{flex:0 0 auto;color:#e8ecff;font:700 12px/1 ui-monospace,Menlo,monospace;white-space:nowrap}
.rp-done{position:absolute;inset:0;z-index:20;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:16px;background:rgba(0,0,0,.62)}
.rp-done[hidden],.rp-loading[hidden]{display:none}
.rp-done h3{color:#fff;font:900 clamp(20px,6vw,28px)/1.2 system-ui,sans-serif;text-shadow:0 2px 8px #000;text-align:center}
.rp-done button{width:min(80%,280px);min-height:46px;padding:8px 12px;border-radius:12px;border:2px solid rgba(255,255,255,.8);background:#3c4fc0;color:#fff;font:800 16px/1.2 system-ui,sans-serif;cursor:pointer;white-space:normal;overflow:hidden}
.rp-done button.rp-d-again{background:#c0862a}
.rp-loading{position:absolute;inset:0;z-index:21;display:flex;align-items:center;justify-content:center;color:#ffe27a;font:800 18px system-ui,sans-serif;background:rgba(6,6,16,.85);text-align:center;padding:16px}
#screen-replay-menu .rp-tabs{display:flex;gap:6px;padding:0 12px;flex:0 0 auto}
#screen-replay-menu .rp-tabs .zukan-tab{flex:1 1 0;min-width:0;white-space:normal;line-height:1.2;padding:8px 4px;overflow:hidden}
#screen-replay-menu .rp-msg{margin:6px 12px 0;padding:6px 10px;border-radius:10px;background:rgba(30,40,90,.85);border:1px solid rgba(150,170,255,.6);color:#fff;font:700 13px/1.4 system-ui,sans-serif;text-align:center;flex:0 0 auto}
#screen-replay-menu .rp-msg.ng{background:rgba(110,25,25,.9);border-color:#ff9a9a}
#screen-replay-menu .rp-msg[hidden]{display:none}
#screen-replay-menu .rp-scroll{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:8px 12px 12px;touch-action:pan-y}
.rp-list{display:flex;flex-direction:column;gap:8px}
.rp-m-desc{overflow-wrap:anywhere}
.rp-empty{color:#cfd8ff;font:600 14px/1.6 system-ui,sans-serif;text-align:center;padding:24px 8px;opacity:.9}
.rp-item{border-radius:12px;padding:8px 10px;background:linear-gradient(180deg,rgba(40,44,96,.92),rgba(20,22,52,.92));border:1.5px solid rgba(140,160,255,.55);color:#fff;box-shadow:0 2px 8px rgba(0,0,0,.4)}
.rp-item.best{border-color:rgba(255,210,90,.85);background:linear-gradient(180deg,rgba(78,58,18,.92),rgba(36,26,10,.92))}
.rp-it-top{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}
.rp-res{flex:0 0 auto;padding:2px 8px;border-radius:999px;font:900 12px/1.3 system-ui,sans-serif}
.rp-res.win{background:#ffcf4a;color:#3a2600}.rp-res.lose{background:#5d6278;color:#fff}
.rp-mode{font:800 14px/1.3 system-ui,sans-serif;min-width:0;overflow-wrap:anywhere}
.rp-date{margin-left:auto;font:600 12px/1.3 ui-monospace,Menlo,monospace;color:#c8d2ff}
.rp-it-stats{display:flex;flex-wrap:wrap;gap:2px 12px;margin-top:4px;font:700 12px/1.4 system-ui,sans-serif;color:#e6eaff}
.rp-it-btns{display:flex;gap:6px;margin-top:6px}
.rp-it-btns button{flex:1 1 0;min-width:0;min-height:38px;padding:4px 4px;border-radius:9px;border:1.5px solid rgba(255,255,255,.75);background:#3c4fc0;color:#fff;font:800 13px/1.15 system-ui,sans-serif;cursor:pointer;white-space:normal;overflow:hidden}
.rp-it-btns .rp-b-best{background:#a8761c}.rp-it-btns .rp-b-best:disabled{background:#5a5030;opacity:.85;cursor:default}
.rp-it-btns .rp-b-del{background:#7a2a2a;flex:0.8 1 0}.rp-it-btns .rp-b-del.ask{background:#d23a3a}
.rp-end{display:flex;flex-direction:column;align-items:center;gap:6px;width:min(100%,340px);padding:8px 10px;border-radius:12px;background:rgba(20,24,60,.82);border:1.5px solid rgba(150,170,255,.6);pointer-events:auto}
.rp-end-q{color:#fff;font:800 14px/1.3 system-ui,sans-serif;text-align:center}
.rp-end-btns{display:flex;gap:6px;width:100%}
.rp-end-btns button{flex:1 1 0;min-width:0;min-height:40px;padding:4px 6px;border-radius:10px;border:1.5px solid rgba(255,255,255,.8);background:#3c4fc0;color:#fff;font:800 13px/1.15 system-ui,sans-serif;cursor:pointer;white-space:normal;overflow:hidden}
.rp-end-btns .rp-end-best{background:#a8761c}
.rp-end-btns button:disabled{opacity:.55;cursor:default}
.rp-end-msg{color:#ffe9a8;font:700 12px/1.35 system-ui,sans-serif;text-align:center}
.rp-end-msg.ng{color:#ffb3b3}.rp-end-msg[hidden]{display:none}
@media (max-height:600px){.rp-end{padding:5px 8px;gap:4px}.rp-end-btns button{min-height:36px}}
`;
let _cssDone = false;
function injectCss() { if (_cssDone) return; _cssDone = true; const s = document.createElement('style'); s.id = 'rp-style'; s.textContent = CSS; document.head.appendChild(s); }

/* ---------------- player ---------------- */
async function loadLines(meta, data) {
  let text;
  if (meta.enc === 'gzip') {
    if (!HAS_GZ) throw new Error('no gzip');
    text = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  } else text = String(data || '');
  const lines = text.split('\n').filter((l) => l.length);
  const times = new Float64Array(lines.length), keys = new Uint8Array(lines.length);
  for (let i = 0; i < lines.length; i++) { const l = lines[i], tab = l.indexOf('\t'); times[i] = parseInt(l, 10) || 0; keys[i] = l.charCodeAt(tab - 1) === 75 ? 1 : 0; }
  if (!lines.length || !keys[0]) throw new Error('bad replay');
  return { lines, times, keys };
}

let H = null; // hooks from main.js

/* 訪問ログ (nikkukyuu-visitlog): リプレイ機能が使われた印だけを送る（ev=ui, t=replay_menu / replay_play / replay_best）。
 * 対戦カウンター・ランキング・PT・セーブデータには触れない。失敗しても何もしない。i は英数字と _ @ . - のみ（Worker 側の形式）。 */
function visitLog(t, i) {
  try {
    const item = String(i == null ? '' : i).replace(/[^A-Za-z0-9_@.-]/g, '').slice(0, 40);
    if (typeof window !== 'undefined' && window.__nkVisitUi) window.__nkVisitUi(t, item, 0);
  } catch (_) { /* ignore */ }
}
function modeTag(m) {
  if (!m) return '';
  const mode = String(m.mode || '').replace(/[^A-Za-z0-9_-]/g, '');
  if (m.mode === 'mission' && m.mission != null) return mode + '.' + String(m.mission).replace(/[^A-Za-z0-9_-]/g, '');
  return mode;
}
const P = { el: null, cv: null, ctx: null, fit: null, ov: null, dec: new Dec(), rec: null, meta: null, idx: -1, vt: 0, playing: false, speed: 1, raf: 0, lastTs: 0, from: 'menu', seeking: false, koKey: '', tmKey: '', cdKey: '' };

function buildPlayer() {
  const s = el('section', 'screen'); s.id = 'screen-replay';
  const stage = el('div', 'rp-stage');
  const fit = el('div', 'rp-fit');
  const cv = el('canvas', 'rp-canvas'); cv.width = 390; cv.height = 700;
  const ov = el('div', 'rp-ov');
  const badge = el('div', 'rp-badge'); badge.setAttribute('data-nk-noi18n', ''); badge.append(el('i'), document.createTextNode('REPLAY'));
  const info = el('div', 'rp-info'); info.setAttribute('data-nk-noi18n', '');
  fit.append(cv, ov);
  const head = el('div', 'rp-head'); head.append(badge, info);
  const done = el('div', 'rp-done'); done.hidden = true; done.setAttribute('data-nk-noi18n', '');
  const dH = el('h3', '', '');
  const bAgain = btn('rp-d-again', '', () => { done.hidden = true; seek(0); P.vt = 0; play(true); });
  const bList = btn('rp-d-list', '', () => closePlayer('menu'));
  const bMenu = btn('rp-d-menu', '', () => closePlayer('title'));
  done.append(dH, bAgain, bList, bMenu);
  const loading = el('div', 'rp-loading', ''); loading.hidden = true; loading.setAttribute('data-nk-noi18n', '');
  stage.append(fit, done, loading);
  const bar = el('div', 'rp-bar'); bar.setAttribute('data-nk-noi18n', '');
  const bPlay = btn('rp-play', '⏸', () => play(!P.playing));
  const bSpeed = btn('rp-speed', '1x', () => { P.speed = P.speed === 1 ? 2 : 1; bSpeed.textContent = P.speed + 'x'; });
  const seekEl = el('input', 'rp-seek'); seekEl.type = 'range'; seekEl.min = '0'; seekEl.max = '1000'; seekEl.step = '1'; seekEl.value = '0';
  seekEl.addEventListener('input', () => { if (!P.rec) return; const t = Number(seekEl.value) / 1000 * lastT(); P.vt = t; seekTime(t); done.hidden = true; drawNow(); });
  const endDrag = () => { P.seeking = false; };
  seekEl.addEventListener('pointerdown', () => { P.seeking = true; });
  seekEl.addEventListener('pointerup', endDrag); seekEl.addEventListener('pointercancel', endDrag); seekEl.addEventListener('change', endDrag);
  const time = el('span', 'rp-time', '0:00 / 0:00');
  const bExit = btn('rp-exit', '', () => closePlayer(P.from === 'end' ? 'title' : 'menu'));
  bar.append(bPlay, bSpeed, seekEl, time, bExit);
  s.append(head, stage, bar);
  document.getElementById('app').appendChild(s);
  Object.assign(P, { el: s, stage, fit, cv, ctx: cv.getContext('2d'), ov, info, done, dH, bAgain, bList, bMenu, loading, bPlay, bSpeed, seekEl, time, bExit });
  window.addEventListener('resize', () => { if (P.el.classList.contains('active')) layoutFit(); let t = window.__rpFitT; clearTimeout(t); window.__rpFitT = setTimeout(() => document.querySelectorAll('[data-rp-fit]').forEach((e) => { if (e.offsetParent) fitText(e); }), 120); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && P.playing) play(false); });
  return s;
}
function labelPlayer() {
  P.dH.textContent = tr('ended'); P.bAgain.textContent = tr('again'); P.bList.textContent = tr('list'); P.bMenu.textContent = tr('menu');
  P.bExit.textContent = tr('exit'); P.loading.textContent = tr('loading');
  P.bSpeed.setAttribute('aria-label', tr('aSpeed')); P.seekEl.setAttribute('aria-label', tr('aSeek')); P.bExit.setAttribute('aria-label', tr('exit'));
}
const lastT = () => (P.rec ? P.rec.times[P.rec.times.length - 1] : 0);
function layoutFit() {
  const L = P.dec.R.x && P.dec.R.x.L;
  const W = (L && L.W) || P.cv.width, Hh = (L && L.H) || P.cv.height;
  const r = P.stage.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const k = Math.min(r.width / W, r.height / Hh);
  P.fit.style.width = Math.floor(W * k) + 'px';
  P.fit.style.height = Math.floor(Hh * k) + 'px';
}
function applyIdx(i) { const l = P.rec.lines[i], tab = l.indexOf('\t'); P.dec.apply(JSON.parse(l.slice(tab + 1)), P.rec.keys[i] === 1); P.idx = i; }
function seek(i) { i = Math.max(0, Math.min(P.rec.lines.length - 1, i)); let k = i; while (k > 0 && !P.rec.keys[k]) k--; P.dec.reset(); for (let j = k; j <= i; j++) applyIdx(j); P.needReset = true; }
function idxAt(t) { const a = P.rec.times; let lo = 0, hi = a.length - 1; if (t <= a[0]) return 0; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m] <= t) lo = m; else hi = m - 1; } return lo; }
function seekTime(t) { const i = idxAt(t); if (i < P.idx || P.idx < 0 || i - P.idx > 300) seek(i); else for (let j = P.idx + 1; j <= i; j++) applyIdx(j); }
function syncDom() {
  const x = P.dec.R.x || {};
  // match timer (same classes / Japanese text as the live game → translated by the page i18n)
  const tmKey = x.w ? 'off' : String(x.tm || 'off') + '|' + (x.tl || 0);
  if (tmKey !== P.tmKey) {
    P.tmKey = tmKey;
    let tEl = P.ov.querySelector('.match-timer');
    if (!tEl) { tEl = el('div', 'match-timer'); tEl.append(el('span', 'mt-main'), el('span', 'mt-sub')); P.ov.appendChild(tEl); }
    const key = x.tm || 'off', main = tEl.querySelector('.mt-main'), sub = tEl.querySelector('.mt-sub');
    if (key === 'off' || x.w) tEl.hidden = true;
    else if (key === 'sd') { tEl.hidden = false; tEl.className = 'match-timer sudden'; main.textContent = '延長戦！'; sub.textContent = '先にダメージを受けた方の負け'; sub.hidden = false; }
    else { tEl.hidden = false; const left = x.tl || 0; tEl.className = 'match-timer' + (left <= 10 ? ' danger final' : left <= 30 ? ' warn' : ''); main.textContent = '残り ' + key; sub.textContent = ''; sub.hidden = true; }
  }
  const cdKey = x.cd == null ? '' : String(x.cd);
  if (cdKey !== P.cdKey) {
    P.cdKey = cdKey;
    let cd = P.ov.querySelector('.match-countdown'), vg = P.ov.querySelector('.match-vignette');
    if (!cd) { cd = el('div', 'match-countdown'); P.ov.appendChild(cd); }
    if (!vg) { vg = el('div', 'match-vignette'); P.ov.appendChild(vg); }
    if (!cdKey) { cd.hidden = true; vg.hidden = true; }
    else { cd.hidden = false; vg.hidden = false; cd.textContent = cdKey; cd.classList.remove('pop'); void cd.offsetWidth; cd.classList.add('pop'); }
  }
  const K = x.ko;
  const koKey = K ? [K.won, K.tu, K.rs, K.tx].join('|') : '';
  if (koKey !== P.koKey) {
    const had = P.koKey;
    P.koKey = koKey;
    let fx = P.ov.querySelector('.ko-fx');
    if (!K) { if (fx) fx.remove(); }
    else {
      if (!fx || !had || had.split('|').slice(0, 3).join('|') !== koKey.split('|').slice(0, 3).join('|')) {
        if (fx) fx.remove();
        fx = el('div', 'ko-fx' + (K.won ? ' ko-win' : ' ko-lose') + (K.tu ? ' ko-time' : ''));
        fx.innerHTML = '<div class="ko-flash"></div>';
        P.ov.appendChild(fx);
      }
      if (K.tx && !fx.querySelector('.ko-text')) {
        const text = K.tu ? 'TIME UP' : (K.rs === 'sudden' ? '決着！' : 'K.O.');
        const sub = K.tu ? '時間切れ' : (K.won ? '撃破！' : '被撃破…');
        const t = el('div', 'ko-text');
        t.style.animationDuration = (K.d || 2).toFixed(2) + 's';
        t.append(el('span', 'ko-main', text), el('span', 'ko-sub', sub));
        fx.appendChild(t);
        const W = P.fit.clientWidth * 0.86;
        requestAnimationFrame(() => t.querySelectorAll('span').forEach((s) => { const w = s.offsetWidth; if (W && w > W) s.style.fontSize = (parseFloat(getComputedStyle(s).fontSize) * W / w).toFixed(1) + 'px'; }));
      }
    }
  }
  const shake = !!(K && K.sk);
  if (shake !== P.cv.classList.contains('ko-shake')) P.cv.classList.toggle('ko-shake', shake);
}
function drawNow() {
  const R = P.dec.R;
  if (!R.s || !R.s.player || !R.x || !R.x.L) return;
  const L = R.x.L;
  if (P.cv.width !== L.W || P.cv.height !== L.H) { P.cv.width = L.W; P.cv.height = L.H; layoutFit(); }
  R.s.botSnap = R.b || null;
  const vnow = (P.meta.p0 || 0) + P.vt;
  if (P.needReset || vnow < (P.lastV || 0)) { try { resetDrawState(); } catch (_) {} P.needReset = false; }
  P.lastV = vnow;
  const own = Object.prototype.hasOwnProperty.call(performance, 'now');
  const prev = performance.now;
  try { performance.now = () => vnow; } catch (_) {}
  try { renderFrame(P.ctx, L, R.s, R.r || null, !!R.x.w); }
  catch (e) { console.warn('replay draw error', e); }
  finally { try { if (own) performance.now = prev; else delete performance.now; } catch (_) {} }
  syncDom();
  const total = lastT();
  P.time.textContent = fmtDur(Math.min(P.vt, total) / 1000) + ' / ' + fmtDur(total / 1000);
  if (!P.seeking) P.seekEl.value = String(total ? Math.round(Math.min(1, P.vt / total) * 1000) : 0);
}
function loop(ts) {
  P.raf = 0;
  if (!P.rec || !P.el.classList.contains('active')) return;
  const dt = Math.min(100, Math.max(0, ts - (P.lastTs || ts)));
  P.lastTs = ts;
  if (P.playing) {
    P.vt += dt * P.speed;
    const end = lastT();
    if (P.vt >= end) { P.vt = end; seekTime(end); drawNow(); finishPlay(); return; }
    seekTime(P.vt);
  }
  drawNow();
  P.raf = requestAnimationFrame(loop);
}
function play(on) {
  if (!P.rec) return;
  if (on && P.vt >= lastT()) { P.vt = 0; seek(0); }
  P.playing = !!on;
  P.done.hidden = true;
  P.bPlay.textContent = P.playing ? '⏸' : '▶';
  P.bPlay.setAttribute('aria-label', tr(P.playing ? 'aPause' : 'aPlay'));
  P.lastTs = 0;
  if (!P.raf) P.raf = requestAnimationFrame(loop);
}
function finishPlay() {
  P.playing = false;
  P.bPlay.textContent = '▶';
  P.bPlay.setAttribute('aria-label', tr('aPlay'));
  // hold the last frame a moment, then offer again / list / menu
  setTimeout(() => { if (P.rec && !P.playing && P.vt >= lastT()) { P.done.hidden = false; fitAll(P.done); } }, 700);
}
function stopPlayer() {
  P.playing = false;
  if (P.raf) cancelAnimationFrame(P.raf);
  P.raf = 0; P.rec = null; P.meta = null; P.dec.reset(); P.idx = -1; P.vt = 0; P.lastV = 0; P.needReset = true;
  try { resetDrawState(); } catch (_) {}
  P.ov.replaceChildren(); P.tmKey = ''; P.cdKey = ''; P.koKey = ''; P.cv.classList.remove('ko-shake');
}
function closePlayer(to) {
  stopPlayer();
  if (to === 'title') { if (H && H.goMenu) H.goMenu(); }
  else openMenu(undefined, true);
}
export async function openReplay(id, from = 'menu') {
  if (!H) return;
  injectCss();
  stopPlayer();
  P.from = from;
  labelPlayer();
  P.done.hidden = true;
  P.loading.hidden = false;
  P.info.textContent = '';
  H.show('replay');
  try {
    if (!isMatchPrepDone()) { try { await prepareMatchAssets(() => {}); } catch (_) {} }
    const [meta, data] = await Promise.all([Store.getMeta(id), Store.getData(id)]);
    if (!meta || data == null) throw new Error('missing');
    const rec = await loadLines(meta, data);
    if (!P.el.classList.contains('active')) return;
    P.meta = meta; P.rec = rec; P.speed = 1; P.bSpeed.textContent = '1x';
    P.info.textContent = modeLabel(meta) + ' · ' + tr(meta.won ? 'win' : 'lose');
    seek(0);
    layoutFit();
    P.loading.hidden = true;
    drawNow();
    play(true);
    visitLog('replay_play', [from === 'end' ? 'end' : 'menu', meta.kind === 'best' ? 'best' : 'hist', modeTag(meta)].join('@'));
  } catch (e) {
    console.warn('replay load failed', e);
    P.loading.textContent = tr('loadNg');
    setTimeout(() => { if (P.el.classList.contains('active') && !P.rec) closePlayer(from === 'end' ? 'title' : 'menu'); }, 1800);
  }
}

/* ---------------- replay menu ---------------- */
const M = { el: null, tab: 'hist', msgT: 0 };
function buildMenu() {
  const s = el('section', 'screen sub-screen space-sub'); s.id = 'screen-replay-menu';
  s.innerHTML = '<div class="sky sky-space"></div><div class="sub-panel" data-nk-noi18n><header class="sub-head"><button type="button" class="sub-back rp-m-back"></button><h2 class="rp-m-title"></h2><p class="sub-desc rp-m-desc"></p><div class="sub-head-glow" aria-hidden="true"></div></header>'
    + '<div class="zukan-tabs rp-tabs" role="tablist"><button type="button" class="zukan-tab active" data-rp-tab="hist" data-rp-fit></button><button type="button" class="zukan-tab" data-rp-tab="best" data-rp-fit></button></div>'
    + '<p class="rp-msg" role="status" aria-live="polite" hidden></p><div class="rp-scroll"><div class="rp-list"></div></div>'
    + '<div class="sub-footer"><button type="button" class="menu-btn rp-m-menu"></button></div></div>';
  document.getElementById('app').appendChild(s);
  s.querySelector('.rp-m-back').addEventListener('click', () => H && H.backToMenu());
  s.querySelector('.rp-m-menu').addEventListener('click', () => H && H.backToMenu());
  s.querySelectorAll('[data-rp-tab]').forEach((b) => b.addEventListener('click', () => { M.tab = b.dataset.rpTab; renderMenu(); }));
  M.el = s;
  return s;
}
function menuMsg(text, ng = false) {
  const m = M.el.querySelector('.rp-msg');
  clearTimeout(M.msgT);
  if (!text) { m.hidden = true; return; }
  m.textContent = text; m.hidden = false; m.classList.toggle('ng', !!ng);
  M.msgT = setTimeout(() => { m.hidden = true; }, ng ? 6000 : 3000);
}
function itemCard(m, bestSrc) {
  const best = m.kind === 'best';
  const c = el('div', 'rp-item' + (best ? ' best' : ''));
  const top = el('div', 'rp-it-top');
  top.append(el('span', 'rp-res ' + (m.won ? 'win' : 'lose'), tr(m.won ? 'win' : 'lose')), el('span', 'rp-mode', modeLabel(m)), el('span', 'rp-date', fmtDate(m.at || 0)));
  const st = el('div', 'rp-it-stats');
  st.append(el('span', '', '⏱ ' + fmtDur((m.dur != null ? m.dur : (m.durMs || 0) / 1000))));
  if (Number.isFinite(m.hp)) st.append(el('span', '', '❤ ' + tr('life') + ' ' + Math.max(0, Math.round(m.hp))));
  if (m.mode !== 'pvp' && Number.isFinite(m.pt) && m.pt > 0) st.append(el('span', '', '💰 +' + Math.round(m.pt) + ' PT'));
  const bs = el('div', 'rp-it-btns');
  bs.append(btn('rp-b-play', tr('play'), () => openReplay(m.id, 'menu')));
  if (!best) {
    const saved = bestSrc.has(m.id);
    const b = btn('rp-b-best', tr(saved ? 'inBest' : 'toBest'), async () => {
      b.disabled = true;
      try { const r = await Store.saveBest(m.id); if (!(r && r.dup)) visitLog('replay_best', ['menu', modeTag(m)].join('@')); menuMsg(tr('savedOk')); await renderMenu(); }
      catch (e) { b.disabled = false; menuMsg(tr(e && e.code === 'full' ? 'full' : 'saveNg'), true); }
    });
    b.disabled = saved;
    b.setAttribute('data-rp-fit', '');
    bs.append(b);
  }
  const d = btn('rp-b-del', tr('del'), async () => {
    if (!d.classList.contains('ask')) { d.classList.add('ask'); d.textContent = tr('delQ'); fitText(d); setTimeout(() => { if (d.isConnected) { d.classList.remove('ask'); d.textContent = tr('del'); fitText(d); } }, 3000); return; }
    d.disabled = true;
    try { await Store.remove(m.id); menuMsg(tr('deleted')); } catch (_) { menuMsg(tr('saveNg'), true); }
    await renderMenu();
  });
  bs.querySelector('.rp-b-play').setAttribute('data-rp-fit', '');
  d.setAttribute('data-rp-fit', '');
  bs.append(d);
  c.append(top, st, bs);
  return c;
}
async function renderMenu() {
  const s = M.el; if (!s) return;
  s.querySelector('.rp-m-back').textContent = tr('back');
  s.querySelector('.rp-m-title').textContent = '🎬 ' + tr('title');
  s.querySelector('.rp-m-desc').textContent = tr('desc'); s.querySelector('.rp-m-desc').setAttribute('data-rp-fit', '');
  s.querySelector('.rp-m-menu').textContent = tr('menu');
  s.querySelectorAll('[data-rp-tab]').forEach((b) => { b.classList.toggle('active', b.dataset.rpTab === M.tab); b.setAttribute('aria-selected', b.dataset.rpTab === M.tab ? 'true' : 'false'); b.textContent = tr(b.dataset.rpTab === 'hist' ? 'tabH' : 'tabB'); });
  const list = s.querySelector('.rp-list');
  let all;
  try { all = await Store.list(); }
  catch (_) { list.replaceChildren(el('p', 'rp-empty', tr('noDb'))); fitAll(s); return; }
  const bestSrc = new Set(all.filter((m) => m.kind === 'best' && m.src).map((m) => m.src));
  const items = all.filter((m) => m.kind === M.tab);
  list.replaceChildren(...(items.length ? items.map((m) => itemCard(m, bestSrc)) : [el('p', 'rp-empty', tr(M.tab === 'hist' ? 'emptyH' : 'emptyB'))]));
  requestAnimationFrame(() => fitAll(s));
}
export function openMenu(tab, fromPlayer = false) {
  if (!H) return;
  injectCss();
  if (tab) M.tab = tab;
  menuMsg('');
  H.show('replayMenu');
  if (!fromPlayer) visitLog('replay_menu', M.tab === 'best' ? 'best' : 'hist'); // 再生画面から一覧へ戻ったときは数えない
  renderMenu();
}

/* ---------------- post-match prompt (result overlay) ---------------- */
/** Adds 「リプレイを見ますか？ ▶見る / ★ベストに保存」 above the menu button. savedP resolves to the history id. */
export function attachEndPrompt(ov, savedP) {
  if (!ov) return;
  injectCss();
  ov.querySelectorAll('.rp-end').forEach((n) => n.remove());
  const box = el('div', 'rp-end'); box.setAttribute('data-nk-noi18n', '');
  const q = el('div', 'rp-end-q', tr('q'));
  const row = el('div', 'rp-end-btns');
  const msg = el('div', 'rp-end-msg', tr('saving'));
  let id = null;
  const bW = btn('rp-end-watch', tr('watch'), () => { if (!id || !H) return; H.leaveGame(); openReplay(id, 'end'); });
  const bB = btn('rp-end-best', tr('saveBest'), async () => {
    if (!id) return;
    bB.disabled = true;
    try { const r = await Store.saveBest(id); if (!(r && r.dup)) { let bm = null; try { bm = await Store.getMeta(id); } catch (_) {} visitLog('replay_best', ['end', modeTag(bm)].join('@')); } msg.textContent = tr('savedOk'); msg.classList.remove('ng'); msg.hidden = false; bB.textContent = tr('inBest'); void r; }
    catch (e) { bB.disabled = false; msg.textContent = tr(e && e.code === 'full' ? 'full' : 'saveNg'); msg.classList.add('ng'); msg.hidden = false; }
  });
  bW.disabled = true; bB.disabled = true;
  bW.setAttribute('data-rp-fit', ''); bB.setAttribute('data-rp-fit', '');
  row.append(bW, bB);
  box.append(q, row, msg);
  const anchor = ov.querySelector('#btn-again');
  if (anchor) ov.insertBefore(box, anchor); else ov.appendChild(box);
  requestAnimationFrame(() => fitAll(box));
  Promise.resolve(savedP).then((sid) => {
    if (!box.isConnected) return;
    id = sid;
    bW.disabled = false; bB.disabled = false;
    msg.hidden = true;
    requestAnimationFrame(() => fitAll(box));
  }).catch(() => {
    if (!box.isConnected) return;
    q.hidden = true; row.hidden = true;
    msg.textContent = tr('saveNg'); msg.classList.add('ng'); msg.hidden = false;
  });
}

/* ---------------- init (main.js) ---------------- */
/** hooks: { show(name), goMenu(), backToMenu(), leaveGame() } → returns the two screens for main's screen map. */
export function initReplay(hooks) {
  H = hooks;
  injectCss();
  const play = buildPlayer();
  const menu = buildMenu();
  labelPlayer();
  return { playEl: play, menuEl: menu, openMenu, openReplay };
}

// test / debug handle (read-only)
window.__stbReplay = { renderAt: (i) => { if (!P.rec) return null; P.playing = false; P.done.hidden = true; seek(i); P.vt = P.rec.times[i]; drawNow(); return P.cv.toDataURL('image/png'); }, Store, Enc, Dec, ReplayRecorder, loadLines, openReplay, openMenu, state: () => ({ idx: P.idx, vt: P.vt, playing: P.playing, n: P.rec ? P.rec.lines.length : 0, total: lastT(), done: !P.done.hidden, meta: P.meta }) };
