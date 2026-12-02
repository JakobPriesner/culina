// Home Screen quick-access kitchen widget: jump straight into Shopping, Meal Plan, New Recipe, or Cookbooks
// via Culina's custom URL scheme (`culina://`).

import SwiftUI
import WidgetKit

struct CulinaQuickEntry: TimelineEntry {
    let date: Date
}

struct CulinaQuickProvider: TimelineProvider {
    func placeholder(in context: Context) -> CulinaQuickEntry {
        CulinaQuickEntry(date: .now)
    }

    func getSnapshot(in context: Context, completion: @escaping (CulinaQuickEntry) -> Void) {
        completion(CulinaQuickEntry(date: .now))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<CulinaQuickEntry>) -> Void) {
        let entry = CulinaQuickEntry(date: .now)
        completion(Timeline(entries: [entry], policy: .never))
    }
}

struct CulinaQuickWidgetView: View {
    @Environment(\.widgetFamily) private var family
    @Environment(\.colorScheme) private var colorScheme

    private var accent: Color {
        colorScheme == .dark
            ? Color(red: 127 / 255, green: 192 / 255, blue: 140 / 255)
            : Color(red: 83 / 255, green: 99 / 255, blue: 64 / 255)
    }

    private var cardSurface: Color {
        colorScheme == .dark
            ? Color(red: 22 / 255, green: 32 / 255, blue: 25 / 255)
            : Color(red: 242 / 255, green: 240 / 255, blue: 234 / 255)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 4) {
                Text("culina")
                    .font(.system(.headline, design: .serif))
                Text(".")
                    .font(.system(.headline, design: .serif))
                    .foregroundStyle(Color(red: 176 / 255, green: 125 / 255, blue: 16 / 255))
                Spacer()
            }

            if family == .systemSmall {
                VStack(spacing: 8) {
                    shortcutTile(title: "Shopping", systemImage: "cart", url: "culina://shopping")
                    shortcutTile(title: "New Recipe", systemImage: "plus.circle", url: "culina://recipes/new")
                }
            } else {
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                    shortcutTile(title: "Shopping", systemImage: "cart", url: "culina://shopping")
                    shortcutTile(title: "Meal Plan", systemImage: "calendar", url: "culina://plan")
                    shortcutTile(title: "New Recipe", systemImage: "plus.circle", url: "culina://recipes/new")
                    shortcutTile(title: "Cookbooks", systemImage: "book.closed", url: "culina://cookbooks")
                }
            }
        }
        .modifier(CulinaWidgetSurface(colorScheme: colorScheme))
    }

    private func shortcutTile(title: String, systemImage: String, url: String) -> some View {
        Link(destination: URL(string: url)!) {
            HStack(spacing: 6) {
                Image(systemName: systemImage)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(accent)
                Text(title)
                    .font(.caption.weight(.medium))
                    .lineLimit(1)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 9)
            .frame(maxWidth: .infinity)
            .background(cardSurface, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
        .buttonStyle(.plain)
    }
}

struct CulinaWidgetSurface: ViewModifier {
    let colorScheme: ColorScheme

    private var surface: Color {
        colorScheme == .dark
            ? Color(red: 13 / 255, green: 20 / 255, blue: 13 / 255)
            : Color(red: 250 / 255, green: 249 / 255, blue: 246 / 255)
    }

    func body(content: Content) -> some View {
        if #available(iOS 17.0, *) {
            content.containerBackground(for: .widget) { surface }
        } else {
            content.padding().background(surface)
        }
    }
}

struct CulinaQuickWidget: Widget {
    let kind = "CulinaQuickWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: CulinaQuickProvider()) { _ in
            CulinaQuickWidgetView()
        }
        .configurationDisplayName("Culina Kitchen")
        .description("Jump straight to your shopping list, meal plan, or a new recipe.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
