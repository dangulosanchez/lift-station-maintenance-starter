import type { Station } from '@pm/contracts';
import { fieldStations } from '@pm/services';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import Search from 'lucide-react-native/icons/search';
import { Link } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, FlatList, Platform, Pressable, StyleSheet, Text, type TextInput, View } from 'react-native';
import { Icon } from '@/components/icon';
import { Action, colors, Copy, Field, Screen, Status } from '@/components/ui';
import { useFieldResource } from '@/data/offline';

export default function Stations() {
  const { resource, reload } = useFieldResource(fieldStations.list);

  if (resource.status === 'ready' && resource.data.stations.length > 0) {
    return <StationDirectory stations={resource.data.stations} fromPhone={resource.data.fromPhone} />;
  }

  return (
    <Screen>
      {resource.status === 'loading' && <Status message="Loading lift stations…" />}
      {resource.status === 'error' && (
        <>
          <Status message={resource.error} error />
          <Action label="Try again" onPress={reload} />
        </>
      )}
      {resource.status === 'ready' && resource.data.stations.length === 0 && <Copy>No lift stations are available.</Copy>}
    </Screen>
  );
}

function normalizeSearch(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function StationDirectory({ stations, fromPhone }: { stations: Station[]; fromPhone?: boolean }) {
  const [query, setQuery] = useState('');
  const searchField = useRef<ComponentRef<typeof TextInput>>(null);
  const searchIndex = useMemo(() => stations.map((station) => ({
    station,
    text: normalizeSearch(`${station.name} ${station.location} ${station.stationCode ? `Code ${station.stationCode}` : ''}`),
  })), [stations]);
  const trimmedQuery = query.trim();
  const terms = normalizeSearch(trimmedQuery).split(/\s+/);
  const matches = trimmedQuery
    ? searchIndex.filter(({ text }) => terms.every((term) => text.includes(term))).map(({ station }) => station)
    : stations;
  const resultCount = matches.length === 1 ? '1 lift station' : `${matches.length} lift stations`;
  const resultMessage = matches.length === 0
    ? 'No lift stations match your search.'
    : resultCount + (trimmedQuery ? ' found.' : '');

  useEffect(() => {
    if (Platform.OS !== 'ios' || !trimmedQuery) return;
    const announcement = setTimeout(() => AccessibilityInfo.announceForAccessibility(resultMessage), 350);
    return () => clearTimeout(announcement);
  }, [resultMessage, trimmedQuery]);

  function clearSearch() {
    setQuery('');
    searchField.current?.focus();
  }

  return (
    <Screen scroll={false}>
      <FlatList
        data={matches}
        keyExtractor={(station) => station.id}
        renderItem={({ item }) => <StationRow station={item} />}
        contentContainerStyle={styles.directory}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={(
          <View style={styles.search}>
            {fromPhone && <Copy muted>Showing stations saved on this phone.</Copy>}
            <Field
              ref={searchField}
              label="Search lift stations"
              icon={Search}
              value={query}
              onChangeText={setQuery}
              placeholder="Name, location, or station code"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
            />
            <View style={styles.searchMeta}>
              <Text accessibilityLiveRegion="polite" style={styles.resultCount}>{resultMessage}</Text>
              {trimmedQuery ? <Action label="Clear search" secondary onPress={clearSearch} /> : null}
            </View>
          </View>
        )}
      />
    </Screen>
  );
}

function StationRow({ station }: { station: Station }) {
  const [focused, setFocused] = useState(false);
  const codeLabel = station.stationCode ? `Code ${station.stationCode}` : '';
  const label = [station.name, station.location, codeLabel].filter(Boolean).join(', ');

  return (
    <Link href={{ pathname: '/stations/[id]', params: { id: station.id } }} asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={label}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={({ pressed }) => [styles.station, pressed && styles.pressed, focused && styles.focused]}
      >
        <View style={styles.stationInfo}>
          <Text style={styles.stationName}>{station.name}</Text>
          <Text style={styles.stationMeta}>{station.location}</Text>
          {codeLabel ? <Text style={styles.stationMeta}>{codeLabel}</Text> : null}
        </View>
        <Icon glyph={ChevronRight} color={colors.primary} />
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  directory: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 28 },
  search: { gap: 8, marginBottom: 14 },
  searchMeta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  resultCount: { color: colors.muted, fontSize: 15, flexGrow: 1, flexShrink: 1 },
  station: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, marginBottom: 10,
    backgroundColor: colors.surface, borderColor: colors.divider, borderWidth: 1, borderRadius: 12,
    paddingHorizontal: 16, paddingVertical: 12,
  },
  pressed: { backgroundColor: colors.selected },
  focused: { outlineColor: colors.text, outlineWidth: 2, outlineOffset: 3 },
  stationInfo: { flex: 1, gap: 2 },
  stationName: { color: colors.text, fontSize: 17, fontWeight: '600' },
  stationMeta: { color: colors.muted, fontSize: 15 },
});
