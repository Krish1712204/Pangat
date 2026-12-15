import Link from "next/link";

// GST above 0% but no GSTIN: bills would charge GST without the number
// that allows it. Shown to the owner and counter staff.
export function GstinWarning({ rate, gstin, isOwner }: { rate: number; gstin: string; isOwner: boolean }) {
  if (rate <= 0 || gstin.trim()) return null;
  return (
    <div role="alert" className="mt-4 rounded-2xl bg-haldi px-4 py-3 text-[#2b0c18]">
      <p className="font-bold">GST is {rate}%, but there is no GSTIN on your bills.</p>
      <p>
        A bill that charges GST must show the restaurant&apos;s GSTIN.{" "}
        {isOwner ? (
          <>
            Add it in{" "}
            <Link href="/dashboard/settings" className="font-bold underline">
              Restaurant settings
            </Link>
            , or set GST to 0% if you cannot charge GST.
          </>
        ) : (
          "Please tell the owner to add it in Restaurant settings."
        )}
      </p>
    </div>
  );
}
