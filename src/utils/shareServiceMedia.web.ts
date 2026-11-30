export type ShareTarget = "system" | "whatsapp";

export const shareServiceImage = async (
  uri: string,
  caption: string,
  _target: ShareTarget,
) => {
  if (!navigator.share || !navigator.canShare) {
    throw new Error("Le partage d’image avec légende n’est pas pris en charge par ce navigateur.");
  }

  const response = await fetch(uri);
  if (!response.ok) throw new Error("Impossible de lire l’image générée.");
  const file = new File([await response.blob()], "inevent-service.png", {
    type: "image/png",
  });
  if (!navigator.canShare({ files: [file] })) {
    throw new Error("Ce navigateur ne permet pas de partager une image avec sa légende.");
  }

  return navigator.share({ files: [file], text: caption });
};

export const shareServiceText = async (title: string, message: string) => {
  if (!navigator.share) throw new Error("Le partage système n’est pas disponible dans ce navigateur.");
  return navigator.share({ title, text: message });
};
