import { INSPECTION_PHOTO_LIMIT, INSPECTION_PHOTO_MAX_BYTES, hasPermission, type Inspection } from '@pm/contracts';
import { fieldStations } from '@pm/services';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import Camera from 'lucide-react-native/icons/camera';
import ImagePlus from 'lucide-react-native/icons/image-plus';
import { useRef, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/auth/session';
import { Action, colors, Copy, Panel, Status, Title } from '@/components/ui';

export type PhotoDraft = { uri: string; base64: string };

async function preparePhoto(asset: ImagePicker.ImagePickerAsset): Promise<PhotoDraft> {
  const context = ImageManipulator.manipulate(asset.uri);
  try {
    if (Math.max(asset.width, asset.height) > 1400) {
      context.resize(asset.width >= asset.height ? { width: 1400 } : { height: 1400 });
    }
    const image = await context.renderAsync();
    try {
      for (const compress of [0.78, 0.55, 0.35]) {
        const photo = await image.saveAsync({ format: SaveFormat.JPEG, base64: true, compress });
        if (photo.base64 && Math.floor(photo.base64.length * 3 / 4) <= INSPECTION_PHOTO_MAX_BYTES) {
          return { uri: photo.uri, base64: photo.base64 };
        }
      }
      throw new Error('This image is too large. Choose a smaller photo.');
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
}

export function VisitPhotoInput({ photos, onChange, onPreparing, disabled }: {
  photos: PhotoDraft[];
  onChange: (photos: PhotoDraft[]) => void;
  onPreparing: (preparing: boolean) => void;
  disabled: boolean;
}) {
  const [preparing, setPreparing] = useState(false);
  const [problem, setProblem] = useState<string>();
  const active = useRef(false);
  const remaining = INSPECTION_PHOTO_LIMIT - photos.length;

  async function select(camera: boolean) {
    if (active.current || disabled || remaining < 1) return;
    active.current = true;
    setPreparing(true);
    onPreparing(true);
    setProblem(undefined);
    try {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        setProblem('Allow camera access in Settings, or choose a photo from your library.');
        return;
      }
      const mediaTypes: ImagePicker.MediaType[] = ['images'];
      const result = camera
        ? await ImagePicker.launchCameraAsync({ mediaTypes })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes, allowsMultipleSelection: remaining > 1, selectionLimit: remaining });
      if (result.canceled) return;
      const selected: PhotoDraft[] = [];
      for (const asset of result.assets.slice(0, remaining)) selected.push(await preparePhoto(asset));
      onChange([...photos, ...selected]);
    } catch {
      setProblem('Could not prepare the photo. Try taking a new one or choosing a different image.');
    } finally {
      active.current = false;
      setPreparing(false);
      onPreparing(false);
    }
  }

  return (
    <Panel>
      <Title section>Visit photos</Title>
      <Copy muted>{photos.length} of {INSPECTION_PHOTO_LIMIT} attached · Optional</Copy>
      {photos.length > 0 && (
        <View style={styles.grid}>
          {photos.map((photo, index) => (
            <View style={styles.tile} key={photo.uri}>
              <Image source={{ uri: photo.uri }} style={styles.thumbnail} accessible accessibilityLabel={`Attached photo ${index + 1}`} />
              <Action label="Remove" accessibilityLabel={`Remove attached photo ${index + 1}`} secondary disabled={disabled || preparing}
                onPress={() => onChange(photos.filter((item) => item !== photo))} />
            </View>
          ))}
        </View>
      )}
      {remaining > 0 && (
        <View style={styles.buttons}>
          <Action label="Take photo" icon={Camera} secondary disabled={disabled || preparing} onPress={() => { void select(true); }} />
          <Action label="Choose photos" icon={ImagePlus} secondary disabled={disabled || preparing} onPress={() => { void select(false); }} />
        </View>
      )}
      {preparing && <Status message="Preparing photos…" />}
      {problem && <Status message={problem} error />}
    </Panel>
  );
}

export function SavedVisitPhotos({ inspection }: { inspection: Pick<Inspection, 'id' | 'stationId' | 'photos'> }) {
  const { user, photoSource } = useSession();
  const [active, setActive] = useState<string>();
  const [failed, setFailed] = useState(false);
  if (!inspection.photos?.length || !hasPermission(user, 'inspections:read')) return null;

  const photos = inspection.photos;
  const title = active && `Visit photo ${photos.findIndex(({ id }) => id === active) + 1} of ${photos.length}`;
  const source = (id: string) => photoSource(fieldStations.photoPath(inspection.stationId, inspection.id, id));

  return (
    <View style={styles.saved}>
      <Title section>Visit photos</Title>
      <View style={styles.grid}>
        {photos.map(({ id }, index) => (
          <Pressable accessibilityRole="button" accessibilityLabel={`Open visit photo ${index + 1} of ${photos.length}`}
            onPress={() => { setFailed(false); setActive(id); }} key={id} style={styles.tile}>
            <Image source={source(id)} style={styles.thumbnail} accessible={false} />
          </Pressable>
        ))}
      </View>
      {active && (
        <Modal animationType="fade" onRequestClose={() => setActive(undefined)}>
          <SafeAreaView accessibilityViewIsModal style={styles.viewer}>
            <Title section>{title}</Title>
            {failed ? <Status message="Could not load this photo. Close it and try again." error /> : (
              <Image accessible accessibilityLabel={title || undefined} source={source(active)} resizeMode="contain"
                style={styles.fullImage} onError={() => setFailed(true)} />
            )}
            <Action label="Close photo" onPress={() => setActive(undefined)} />
          </SafeAreaView>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: '46%', minWidth: 110, gap: 6 },
  thumbnail: { aspectRatio: 1.4, width: '100%', borderRadius: 10, backgroundColor: colors.selected },
  saved: { gap: 10 },
  viewer: { flex: 1, backgroundColor: colors.canvas, padding: 20, gap: 14 },
  fullImage: { flex: 1, width: '100%', backgroundColor: colors.selected, borderRadius: 12 },
});
