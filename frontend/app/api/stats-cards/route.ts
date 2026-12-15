import { NextResponse } from 'next/server';
import { getResilientData, saveResilientFallback } from '@/lib/db-fallback';
import { requireAuth } from '@/lib/rbac';
import { calculateAndSyncStatsCards } from '@/lib/stats-calculator';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const getLocalCards = async (): Promise<any[]> => {
  return await getResilientData('stats_cards.json', []);
};

const saveLocalCards = async (cards: any[]) => {
  await saveResilientFallback('stats_cards.json', cards);
};

// GET all stats cards dynamically calculated from Donations + Verified Beneficiaries
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const includeDetails = searchParams.get('details') === '1';

    const { cards, breakdown } = await calculateAndSyncStatsCards();

    if (includeDetails) {
      return NextResponse.json(
        { success: true, cards, breakdown },
        {
          headers: {
            'Cache-Control': 'no-store, max-age=0, must-revalidate',
          },
        }
      );
    }

    return NextResponse.json(cards, {
      headers: {
        'Cache-Control': 'no-store, max-age=0, must-revalidate',
      },
    });
  } catch (error: any) {
    console.error("Error dynamically aggregating stats cards:", error);
    const fallbackCards = await getLocalCards();
    return NextResponse.json(fallbackCards, {
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  }
}

// POST add a new stats card (Admin Only)
export async function POST(request: Request) {
  const auth = await requireAuth(request, ['admin']);
  if (!auth.authorized) {
    return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status });
  }
  try {
    const body = await request.json();
    const { title, base_value, prefix, suffix, icon, category } = body;

    if (!title) {
      return NextResponse.json({ success: false, error: "Title is required" }, { status: 400 });
    }

    const cards = await getLocalCards();
    const newCard = {
      id: Date.now(),
      title,
      base_value: parseFloat(base_value) || 0,
      prefix: prefix || "",
      suffix: suffix || "",
      icon: icon || "rupee",
      category: category || "none"
    };

    cards.push(newCard);
    await saveLocalCards(cards);

    return NextResponse.json({ success: true, card: newCard });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

// PUT modify an existing stats card (Admin Only)
export async function PUT(request: Request) {
  const auth = await requireAuth(request, ['admin']);
  if (!auth.authorized) {
    return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status });
  }
  try {
    const body = await request.json();
    const { id, title, base_value, prefix, suffix, icon, category } = body;

    if (!id || !title) {
      return NextResponse.json({ success: false, error: "ID and Title are required" }, { status: 400 });
    }

    const cards = await getLocalCards();
    const cardIndex = cards.findIndex(c => c.id === id);

    if (cardIndex === -1) {
      return NextResponse.json({ success: false, error: "Card not found" }, { status: 404 });
    }

    cards[cardIndex] = {
      ...cards[cardIndex],
      title,
      base_value: parseFloat(base_value) || 0,
      prefix: prefix || "",
      suffix: suffix || "",
      icon: icon || "rupee",
      category: category || "none"
    };

    await saveLocalCards(cards);
    return NextResponse.json({ success: true, card: cards[cardIndex] });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

// DELETE a stats card (Admin Only)
export async function DELETE(request: Request) {
  const auth = await requireAuth(request, ['admin']);
  if (!auth.authorized) {
    return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status });
  }
  try {
    const { searchParams } = new URL(request.url);
    const idStr = searchParams.get('id');

    if (!idStr) {
      return NextResponse.json({ success: false, error: "ID is missing" }, { status: 400 });
    }

    const id = parseInt(idStr, 10);
    const cards = await getLocalCards();
    const updatedCards = cards.filter(c => c.id !== id);

    if (cards.length === updatedCards.length) {
      return NextResponse.json({ success: false, error: "Card not found" }, { status: 404 });
    }

    await saveLocalCards(updatedCards);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
