package templates

// PageData contains all data passed to page templates
type PageData struct {
	// Page identification
	Page  string // Current page name (e.g., "players", "settings")
	Title string // Page title for <title> tag

	// Application metadata
	Version string // Application version
	IsHost  bool   // Whether the request comes from the PC running the radar

	// Navigation items
	NavItems []NavItem
}

// NavItem represents a navigation menu item
type NavItem struct {
	Path   string // URL path (e.g., "/players")
	Label  string // Display label
	Icon   string // Lucide icon name (e.g., "users")
	Active bool   // Whether this item is currently active
}

// DefaultNavItems returns the default navigation items for OpenRadar
func DefaultNavItems() []NavItem {
	return []NavItem{
		{Path: "/", Label: "Radar", Icon: "radar"},
		{Path: "/players", Label: "Players", Icon: "users"},
		{Path: "/resources", Label: "Resources", Icon: "gem"},
		{Path: "/enemies", Label: "Enemies", Icon: "skull"},
		{Path: "/chests", Label: "Chests", Icon: "archive"},
		{Path: "/dungeons", Label: "Dungeons & Mists", Icon: "door-open"},
		{Path: "/ignorelist", Label: "Ignore list", Icon: "user-x"},
		{Path: "/settings", Label: "Settings", Icon: "settings"},
	}
}

// NewPageData creates the data of a menu page, titled after its menu entry
func NewPageData(page string) *PageData {
	navItems := DefaultNavItems()
	var title string

	// Mark active nav item
	for i := range navItems {
		if navItems[i].Path == "/"+page || (page == "radar" && navItems[i].Path == "/") {
			navItems[i].Active = true
			title = "OpenRadar - " + navItems[i].Label
		}
	}

	return &PageData{
		Page:     page,
		Title:    title,
		NavItems: navItems,
	}
}

// WithVersion sets the version and returns the PageData for chaining
func (p *PageData) WithVersion(version string) *PageData {
	p.Version = version
	return p
}

// WithIsHost sets the host flag and returns the PageData for chaining
func (p *PageData) WithIsHost(isHost bool) *PageData {
	p.IsHost = isHost
	return p
}
