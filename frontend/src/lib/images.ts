export function imagePlan(width: number, height: number, detail: boolean) {
  const scale = detail
    ? Math.min(1, 2000 / width, 30000 / height, Math.sqrt(32000000 / (width * height)))
    : Math.min(1, 1600 / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    quality: detail ? 0.96 : 0.82,
  };
}
export async function uploadImage(file: File, detail = false) {
  if (!file.type.startsWith('image/')) throw new Error('Зөвхөн зураг файл оруулна уу.');
  if (file.size > 12 * 1024 * 1024) throw new Error('Зургийн хэмжээ 12MB-аас бага байх ёстой.');
  const source = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Зургийг уншиж чадсангүй.'));
      image.src = source;
    });
    if (detail && image.naturalWidth < 720)
      throw new Error('Дэлгэрэнгүй зургийн эх өргөн хамгийн багадаа 720px байна.');
    const plan = imagePlan(image.naturalWidth, image.naturalHeight, detail);
    const canvas = document.createElement('canvas');
    canvas.width = plan.width;
    canvas.height = plan.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Зураг хөрвүүлэх боломжгүй байна.');
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, plan.width, plan.height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (value) =>
          value?.type === 'image/webp'
            ? resolve(value)
            : reject(new Error('Энэ хөтөч WebP хөрвүүлэлтийг дэмжихгүй байна.')),
        'image/webp',
        plan.quality,
      ),
    );
    const name =
      file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-') || 'nudema-image';
    const result = await window.NudemaStore.uploadImage(blob, name + '.webp', {
      profile: detail ? 'detail-v3' : 'standard-v1',
      width: plan.width,
      height: plan.height,
    });
    canvas.width = canvas.height = 1;
    return result.url;
  } finally {
    URL.revokeObjectURL(source);
  }
}
