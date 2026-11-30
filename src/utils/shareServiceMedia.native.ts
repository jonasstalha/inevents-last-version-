import * as Clipboard from "expo-clipboard";
import * as Sharing from "expo-sharing";
import { Share } from "react-native";

export type ShareTarget = "system" | "whatsapp";

export const shareServiceImage = async (
  uri: string,
  caption: string,
  _target: ShareTarget,
) => {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("Le partage de fichiers n’est pas disponible sur cet appareil.");
  }
  await Clipboard.setStringAsync(caption);
  return Sharing.shareAsync(uri, {
    mimeType: "image/png",
    UTI: "public.png",
    dialogTitle: "Image du service (légende copiée)",
  });
};

export const shareServiceText = async (title: string, message: string) =>
  Share.share({ title, message });
