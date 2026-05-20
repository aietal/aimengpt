import { IconCheck, IconFileX, IconX } from '@tabler/icons-react';
import { FC, useState } from 'react';
import toast from 'react-hot-toast';

import { useTranslation } from 'next-i18next';

import { SidebarButton } from '@/components/Sidebar/SidebarButton';

export const ClearUploadedDocuments: FC = () => {
  const [isConfirming, setIsConfirming] = useState<boolean>(false);
  const [isClearing, setIsClearing] = useState<boolean>(false);

  const { t } = useTranslation('sidebar');

  const handleClearUploadedDocuments = async () => {
    setIsClearing(true);

    try {
      const response = await fetch('/api/delete-collection', {
        method: 'DELETE',
      });

      if (!response.ok) {
        throw new Error(response.statusText);
      }

      toast.success('Uploaded documents cleared.');
      setIsConfirming(false);
    } catch (error) {
      console.error('Error clearing uploaded documents:', error);
      toast.error('Unable to clear uploaded documents.');
    } finally {
      setIsClearing(false);
    }
  };

  return isConfirming ? (
    <div className="flex w-full cursor-pointer items-center rounded-lg py-3 px-3 hover:bg-gray-500/10">
      <IconFileX size={18} />

      <div className="ml-3 flex-1 text-left text-[12.5px] leading-3 text-white">
        {isClearing ? t('Clearing...') : t('Clear uploaded files?')}
      </div>

      <div className="flex w-[40px]">
        <IconCheck
          className="ml-auto mr-1 min-w-[20px] text-neutral-400 hover:text-neutral-100"
          size={18}
          onClick={(e) => {
            e.stopPropagation();
            if (!isClearing) {
              void handleClearUploadedDocuments();
            }
          }}
        />

        <IconX
          className="ml-auto min-w-[20px] text-neutral-400 hover:text-neutral-100"
          size={18}
          onClick={(e) => {
            e.stopPropagation();
            if (!isClearing) {
              setIsConfirming(false);
            }
          }}
        />
      </div>
    </div>
  ) : (
    <SidebarButton
      text={t('Clear uploaded files')}
      icon={<IconFileX size={18} />}
      onClick={() => setIsConfirming(true)}
    />
  );
};
